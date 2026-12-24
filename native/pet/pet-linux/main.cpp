// Antigravity Native 3D Desktop Pet — Linux Pure Native (X11 ARGB + EGL + GLES3 + Cairo/Pango)
// Targets: linux-x64 & linux-arm64. Uses single-syscall poll() for 0.0% CPU idle sleep!

#include <X11/Xatom.h>
#include <X11/Xlib.h>
#include <X11/Xresource.h>
#include <X11/Xutil.h>
#include <X11/extensions/Xrandr.h>
#include <X11/extensions/shape.h>
#include <X11/keysym.h>

#include <EGL/egl.h>
#include <EGL/eglext.h>
#include <GLES3/gl3.h>

#include <cairo/cairo.h>
#include <cairo/cairo-xlib.h>
#include <pango/pangocairo.h>

#include <csignal>
#include <fcntl.h>
#include <poll.h>
#include <unistd.h>

#include "../pet-common/geometry.hpp"
#include "../pet-common/state.hpp"
#include "../pet-common/sprite_assets.hpp"
#include "shaders_gles.hpp"

#include <chrono>
#include <cmath>
#include <cstdio>
#include <cstdlib>
#include <cstring>
#include <filesystem>
#include <fstream>
#include <map>
#include <string>
#include <vector>

using namespace agpet;

static constexpr float PET_CENTER_NDC_Y = -0.15f;

static bool detect_linux_on_battery() {
    namespace fs = std::filesystem;
    std::error_code ec;
    bool ac_online = false, discharging = false;
    for (const auto& ent : fs::directory_iterator("/sys/class/power_supply", ec)) {
        std::ifstream tf(ent.path() / "type");
        std::string kind;
        if (!std::getline(tf, kind)) continue;
        if (kind == "Mains") {
            std::ifstream of(ent.path() / "online");
            std::string val;
            if (std::getline(of, val) && val == "1") ac_online = true;
        } else if (kind == "Battery") {
            std::ifstream sf(ent.path() / "status");
            std::string st;
            if (std::getline(sf, st) && st == "Discharging") discharging = true;
        }
    }
    return discharging && !ac_online;
}

static PowerTier detect_linux_power_tier() {
    return detect_linux_on_battery() ? PowerTier::Battery : PowerTier::Ac;
}

static PetLocale detect_linux_locale() {
    for (const char* env : {"LC_ALL", "LC_MESSAGES", "LANG"}) {
        const char* val = std::getenv(env);
        if (val && val[0]) {
            std::string s(val);
            auto dot = s.find('.');
            if (dot != std::string::npos) s.resize(dot);
            auto at = s.find('@');
            if (at != std::string::npos) s.resize(at);
            return parse_locale(s);
        }
    }
    return PetLocale::En;
}

static bool detect_linux_dark_mode() {
    if (const char* theme = std::getenv("GTK_THEME")) {
        std::string low(theme);
        for (char& c : low) if (c >= 'A' && c <= 'Z') c = static_cast<char>(c - 'A' + 'a');
        if (low.find("dark") != std::string::npos) return true;
    }
    if (const char* cfgbg = std::getenv("COLORFGBG")) {
        std::string s(cfgbg);
        auto sep = s.rfind(';');
        if (sep != std::string::npos && sep + 1 < s.size()) {
            int bg = std::atoi(s.c_str() + sep + 1);
            if (bg >= 0 && bg <= 6) return true;
        }
    }
    return false;
}

static volatile sig_atomic_t g_signal_quit = 0;

static void handle_term_signal(int) {
    g_signal_quit = 1;
}

static int x11_nonfatal_error_handler(Display*, XErrorEvent*) {
    // Ignore transient BadWindow / BadMatch / BadDrawable from destroyed foreign windows
    return 0;
}

struct GpuMesh {
    GLuint vao = 0, vbo = 0, ibo = 0;
    GLsizei index_count = 0;
    size_t tris = 0;
};

static GLuint compile_shader(GLenum type, const char* src) {
    GLuint s = glCreateShader(type);
    glShaderSource(s, 1, &src, nullptr);
    glCompileShader(s);
    GLint ok = 0;
    glGetShaderiv(s, GL_COMPILE_STATUS, &ok);
    if (!ok) {
        char log[1024]{};
        glGetShaderInfoLog(s, sizeof(log), nullptr, log);
        std::fprintf(stderr, "[antigravity-pet] GLES shader error: %s\n", log);
        glDeleteShader(s);
        return 0;
    }
    return s;
}

static GLuint link_program(const char* vs_src, const char* fs_src) {
    GLuint vs = compile_shader(GL_VERTEX_SHADER, vs_src);
    GLuint fs = compile_shader(GL_FRAGMENT_SHADER, fs_src);
    if (!vs || !fs) {
        if (vs) glDeleteShader(vs);
        if (fs) glDeleteShader(fs);
        return 0;
    }
    GLuint p = glCreateProgram();
    glAttachShader(p, vs);
    glAttachShader(p, fs);
    glLinkProgram(p);
    glDeleteShader(vs);
    glDeleteShader(fs);
    GLint ok = 0;
    glGetProgramiv(p, GL_LINK_STATUS, &ok);
    if (!ok) {
        char log[1024]{};
        glGetProgramInfoLog(p, sizeof(log), nullptr, log);
        std::fprintf(stderr, "[antigravity-pet] GLES link error: %s\n", log);
        glDeleteProgram(p);
        return 0;
    }
    return p;
}

struct PetProgLocs {
    GLint proj = -1, model = -1, norm_c0 = -1, norm_c1 = -1, norm_c2 = -1;
    GLint p0 = -1, p1 = -1, p2 = -1, p3 = -1, p4 = -1, p5 = -1;
    void cache(GLuint prog) {
        proj = glGetUniformLocation(prog, "uProj");
        model = glGetUniformLocation(prog, "uModel");
        norm_c0 = glGetUniformLocation(prog, "uNormC0");
        norm_c1 = glGetUniformLocation(prog, "uNormC1");
        norm_c2 = glGetUniformLocation(prog, "uNormC2");
        p0 = glGetUniformLocation(prog, "uP0");
        p1 = glGetUniformLocation(prog, "uP1");
        p2 = glGetUniformLocation(prog, "uP2");
        p3 = glGetUniformLocation(prog, "uP3");
        p4 = glGetUniformLocation(prog, "uP4");
        p5 = glGetUniformLocation(prog, "uP5");
    }
};

struct LinuxPetApp {
    Display* dpy = nullptr;
    Window win = 0;
    int screen = 0;
    XVisualInfo argb_vinfo{};
    Colormap argb_cmap = 0;
    EGLDisplay egl_dpy = EGL_NO_DISPLAY;
    EGLContext egl_ctx = EGL_NO_CONTEXT;
    EGLSurface egl_surf = EGL_NO_SURFACE;

    PetAppState state;
    float ui_scale = 1.0f;
    int win_x = 0, win_y = 0;
    int win_w = 118, win_h = 134;
    bool pos_dirty = false;
    bool running = true;

    int scaled_px(int logical) const {
        return std::max(1, static_cast<int>(std::lround(static_cast<float>(logical) * ui_scale)));
    }

    static float detect_x11_ui_scale(Display* dpy, int screen) {
        // 1. Prefer Xft.dpi from X11 RESOURCE_MANAGER (authoritative on Xorg & most XWayland sessions)
        if (const char* xrm_str = XResourceManagerString(dpy)) {
            XrmInitialize();
            if (XrmDatabase db = XrmGetStringDatabase(xrm_str)) {
                char* type = nullptr;
                XrmValue val{};
                if (XrmGetResource(db, "Xft.dpi", "Xft.Dpi", &type, &val) && val.addr) {
                    float dpi = std::strtof(val.addr, nullptr);
                    XrmDestroyDatabase(db);
                    if (dpi >= 96.0f && dpi <= 480.0f) {
                        return std::clamp(dpi / 96.0f, 1.0f, 3.0f);
                    }
                } else {
                    XrmDestroyDatabase(db);
                }
            }
        }
        // 2. Explicit toolkit scale env vars
        for (const char* env : {"GDK_SCALE", "QT_SCALE_FACTOR", "ELM_SCALE"}) {
            if (const char* v = std::getenv(env)) {
                float s = std::strtof(v, nullptr);
                if (s >= 1.0f && s <= 3.0f) return s;
            }
        }
        // 3. Per-monitor physical DPI via XRandR (avoids misclassifying dual-1080p 3840px virtual screens as 2x)
        int nmon = 0;
        if (XRRMonitorInfo* mons = XRRGetMonitors(dpy, RootWindow(dpy, screen), True, &nmon)) {
            const XRRMonitorInfo* chosen = nullptr;
            for (int i = 0; i < nmon; ++i) {
                if (mons[i].primary) { chosen = &mons[i]; break; }
            }
            if (!chosen && nmon > 0) chosen = &mons[0];
            float scale = 1.0f;
            if (chosen && chosen->width > 0 && chosen->mwidth > 0) {
                float phys_dpi = (static_cast<float>(chosen->width) * 25.4f) / static_cast<float>(chosen->mwidth);
                if (phys_dpi >= 132.0f && phys_dpi <= 480.0f) {
                    scale = std::clamp(phys_dpi / 96.0f, 1.0f, 3.0f);
                }
            }
            XRRFreeMonitors(mons);
            return scale;
        }
        return 1.0f;
    }

    static EGLDisplay get_x11_egl_display(Display* dpy) {
        // Explicitly request the X11 EGL platform via dynamic eglGetProcAddress lookup
        // (avoids hard-linking EGL 1.5 symbols on older libEGL and prevents Mesa from treating Display* as wl_display*).
        constexpr EGLenum kPlatformX11 = 0x31D5; // EGL_PLATFORM_X11_KHR / EGL_PLATFORM_X11_EXT
        using GetPlatformDisplayExtFn = EGLDisplay (*)(EGLenum, void*, const EGLint*);
        if (auto fn = reinterpret_cast<GetPlatformDisplayExtFn>(
                eglGetProcAddress("eglGetPlatformDisplayEXT"))) {
            EGLDisplay ed = fn(kPlatformX11, static_cast<void*>(dpy), nullptr);
            if (ed != EGL_NO_DISPLAY) return ed;
        }
        using GetPlatformDisplay15Fn = EGLDisplay (*)(EGLenum, void*, const EGLAttrib*);
        if (auto fn = reinterpret_cast<GetPlatformDisplay15Fn>(
                eglGetProcAddress("eglGetPlatformDisplay"))) {
            EGLDisplay ed = fn(kPlatformX11, static_cast<void*>(dpy), nullptr);
            if (ed != EGL_NO_DISPLAY) return ed;
        }
        return eglGetDisplay(reinterpret_cast<EGLNativeDisplayType>(dpy));
    }

    static bool choose_argb_egl_config(EGLDisplay ed, VisualID target_vid, EGLConfig& out_cfg) {
        auto has_alpha8 = [&](EGLConfig c) -> bool {
            EGLint alpha = 0;
            return eglGetConfigAttrib(ed, c, EGL_ALPHA_SIZE, &alpha) && alpha >= 8;
        };
        auto try_choose = [&](const EGLint* attrs, bool require_exact_vid) -> bool {
            EGLint total = 0;
            if (!eglChooseConfig(ed, attrs, nullptr, 0, &total) || total <= 0) return false;
            std::vector<EGLConfig> cfgs(static_cast<size_t>(total));
            EGLint got = 0;
            if (!eglChooseConfig(ed, attrs, cfgs.data(), total, &got) || got <= 0) return false;
            for (EGLint i = 0; i < got; ++i) {
                if (!has_alpha8(cfgs[i])) continue;
                if (!require_exact_vid) {
                    out_cfg = cfgs[i];
                    return true;
                }
                EGLint vid = 0;
                if (eglGetConfigAttrib(ed, cfgs[i], EGL_NATIVE_VISUAL_ID, &vid) &&
                    static_cast<VisualID>(vid) == target_vid) {
                    out_cfg = cfgs[i];
                    return true;
                }
            }
            return false;
        };

        const EGLint msaa_attrs[] = {
            EGL_SURFACE_TYPE, EGL_WINDOW_BIT,
            EGL_RENDERABLE_TYPE, EGL_OPENGL_ES3_BIT,
            EGL_RED_SIZE, 8, EGL_GREEN_SIZE, 8, EGL_BLUE_SIZE, 8, EGL_ALPHA_SIZE, 8,
            EGL_DEPTH_SIZE, 24, EGL_SAMPLE_BUFFERS, 1, EGL_SAMPLES, 4,
            EGL_NONE
        };
        const EGLint plain_attrs[] = {
            EGL_SURFACE_TYPE, EGL_WINDOW_BIT,
            EGL_RENDERABLE_TYPE, EGL_OPENGL_ES3_BIT,
            EGL_RED_SIZE, 8, EGL_GREEN_SIZE, 8, EGL_BLUE_SIZE, 8, EGL_ALPHA_SIZE, 8,
            EGL_DEPTH_SIZE, 24, EGL_NONE
        };
        if (try_choose(msaa_attrs, true)) return true;
        if (try_choose(plain_attrs, true)) return true;
        if (try_choose(msaa_attrs, false)) return true;
        return try_choose(plain_attrs, false);
    }

    static std::filesystem::path window_state_path() {
        const char* xdg = std::getenv("XDG_CONFIG_HOME");
        if (xdg && xdg[0]) {
            return std::filesystem::path(xdg) / "antigravity-plugin" / "pet-window.json";
        }
        const char* home = std::getenv("HOME");
        if (home && home[0]) {
            return std::filesystem::path(home) / ".config" / "antigravity-plugin" / "pet-window.json";
        }
        return {};
    }

    static bool load_window_state(int& out_x, int& out_y, int& out_size) {
        auto p = window_state_path();
        if (p.empty()) return false;
        std::ifstream in(p);
        if (!in) return false;
        std::string content((std::istreambuf_iterator<char>(in)), std::istreambuf_iterator<char>());
        auto read_int = [&](const char* key, int& dst) -> bool {
            std::string pat = std::string("\"") + key + "\"";
            auto pos = content.find(pat);
            if (pos == std::string::npos) return false;
            pos = content.find(':', pos + pat.size());
            if (pos == std::string::npos) return false;
            char* endp = nullptr;
            long v = std::strtol(content.c_str() + pos + 1, &endp, 10);
            if (endp == content.c_str() + pos + 1) return false;
            dst = static_cast<int>(v);
            return true;
        };
        int sx = 0, sy = 0, ssz = 1;
        if (!read_int("x", sx) || !read_int("y", sy)) return false;
        read_int("size", ssz);
        out_x = sx;
        out_y = sy;
        out_size = std::clamp(ssz, 0, static_cast<int>(SIZE_PRESETS.size()) - 1);
        return true;
    }

    void save_window_state() {
        auto p = window_state_path();
        if (p.empty()) return;
        std::error_code ec;
        std::filesystem::create_directories(p.parent_path(), ec);
        auto tmp = p;
        tmp += ".tmp";
        {
            std::ofstream out(tmp, std::ios::trunc);
            if (!out) return;
            out << "{\"x\":" << win_x << ",\"y\":" << win_y << ",\"size\":" << state.size_idx << "}\n";
            out.flush();
            if (!out.good()) return;
        }
        std::filesystem::rename(tmp, p, ec);
        pos_dirty = false;
    }

    GLuint prog_prism = 0, prog_ferro = 0, prog_mobius = 0, prog_gemini = 0;
    GLuint prog_amb = 0, prog_orb = 0, prog_bub = 0, prog_pix = 0, prog_sprite = 0;
    PetProgLocs loc_prism{}, loc_ferro{}, loc_mobius{}, loc_gemini{};
    GLint loc_a0 = -1, loc_a1 = -1, loc_a2 = -1;
    GLint loc_q0 = -1, loc_q1 = -1, loc_q2 = -1, loc_q3 = -1;
    GLint loc_s0 = -1, loc_s1 = -1, loc_s2 = -1, loc_s3 = -1, loc_s4 = -1, loc_sprite_tex = -1;
    GLint loc_bub_rect = -1, loc_bub_tex = -1;
    GLuint dummy_vao = 0, orb_vao = 0, orb_vbo = 0;
    GLuint bub_tex = 0;
    struct LinuxSpriteEntry { GLuint tex = 0; int cols = 4; int rows = 2; };
    std::array<LinuxSpriteEntry, 4> sprite_entries{};
    std::string custom_sprites_dir;
    int bub_w = 0, bub_h = 0;
    std::optional<BubbleSpec> cached_bubble;
    std::map<std::string, GpuMesh> meshes;
    std::vector<OrbiterInstance> back_insts, front_insts;

    bool left_down = false, right_down = false, right_dragged = false;
    bool has_last_win_pos = false;
    int down_x = 0, down_y = 0, last_x = 0, last_y = 0;
    std::chrono::steady_clock::time_point last_click = std::chrono::steady_clock::now() - std::chrono::seconds(5);
    std::chrono::steady_clock::time_point last_frame = std::chrono::steady_clock::now();
    std::chrono::steady_clock::time_point last_power_poll = std::chrono::steady_clock::now();
    std::chrono::steady_clock::time_point last_fs_poll = std::chrono::steady_clock::now();
    std::chrono::steady_clock::time_point last_hz_poll = std::chrono::steady_clock::now() - std::chrono::seconds(10);
    bool hidden_for_fullscreen = false;

    void activate_antigravity_x11() {
        Atom client_list = XInternAtom(dpy, "_NET_CLIENT_LIST", True);
        Atom net_wm_name = XInternAtom(dpy, "_NET_WM_NAME", True);
        Atom utf8_atom = XInternAtom(dpy, "UTF8_STRING", True);
        Atom active_atom = XInternAtom(dpy, "_NET_ACTIVE_WINDOW", False);
        if (client_list == None || active_atom == None) return;
        Atom actual_type = None;
        int actual_fmt = 0;
        unsigned long nitems = 0, bytes_after = 0;
        unsigned char* prop = nullptr;
        if (XGetWindowProperty(dpy, RootWindow(dpy, screen), client_list, 0, 1024, False, XA_WINDOW,
                               &actual_type, &actual_fmt, &nitems, &bytes_after, &prop) != Success || !prop) {
            return;
        }
        Window* wins = reinterpret_cast<Window*>(prop);
        Window target = None;
        for (unsigned long i = 0; i < nitems && target == None; ++i) {
            Window w = wins[i];
            if (w == None || w == win) continue;
            std::string title;
            unsigned char* tprop = nullptr;
            unsigned long tn = 0, tba = 0;
            Atom ttype = None;
            int tfmt = 0;
            if (net_wm_name != None &&
                XGetWindowProperty(dpy, w, net_wm_name, 0, 256, False, utf8_atom,
                                   &ttype, &tfmt, &tn, &tba, &tprop) == Success && tprop) {
                title.assign(reinterpret_cast<char*>(tprop), tn);
                XFree(tprop);
            } else {
                char* name = nullptr;
                if (XFetchName(dpy, w, &name) && name) {
                    title = name;
                    XFree(name);
                }
            }
            if (title.find("Antigravity") != std::string::npos &&
                title.find("Antigravity Pet") == std::string::npos) {
                target = w;
            }
        }
        XFree(prop);
        if (target != None) {
            XEvent ev{};
            ev.xclient.type = ClientMessage;
            ev.xclient.window = target;
            ev.xclient.message_type = active_atom;
            ev.xclient.format = 32;
            ev.xclient.data.l[0] = 1;
            ev.xclient.data.l[1] = CurrentTime;
            XSendEvent(dpy, RootWindow(dpy, screen), False, SubstructureRedirectMask | SubstructureNotifyMask, &ev);
            XFlush(dpy);
        }
    }

    bool detect_x11_fullscreen() {
        Atom active_atom = XInternAtom(dpy, "_NET_ACTIVE_WINDOW", True);
        Atom state_atom = XInternAtom(dpy, "_NET_WM_STATE", True);
        Atom fs_atom = XInternAtom(dpy, "_NET_WM_STATE_FULLSCREEN", True);
        if (active_atom == None || state_atom == None || fs_atom == None) return false;
        Atom actual_type = None;
        int actual_fmt = 0;
        unsigned long nitems = 0, bytes_after = 0;
        unsigned char* prop = nullptr;
        if (XGetWindowProperty(dpy, RootWindow(dpy, screen), active_atom, 0, 1, False, AnyPropertyType,
                               &actual_type, &actual_fmt, &nitems, &bytes_after, &prop) != Success || !prop) {
            return false;
        }
        Window active_win = (nitems >= 1 && actual_fmt == 32) ? *reinterpret_cast<Window*>(prop) : None;
        XFree(prop);
        if (active_win == None || active_win == win) return false;

        prop = nullptr;
        if (XGetWindowProperty(dpy, active_win, state_atom, 0, 32, False, XA_ATOM,
                               &actual_type, &actual_fmt, &nitems, &bytes_after, &prop) != Success || !prop) {
            return false;
        }
        bool is_fs = false;
        if (actual_fmt == 32) {
            Atom* atoms = reinterpret_cast<Atom*>(prop);
            for (unsigned long i = 0; i < nitems; ++i) {
                if (atoms[i] == fs_atom) { is_fs = true; break; }
            }
        }
        XFree(prop);
        if (!is_fs) return false;

        // Only hide when the fullscreen window overlaps the pet's monitor/position
        XWindowAttributes attr{};
        int ax = 0, ay = 0;
        Window child = None;
        if (XGetWindowAttributes(dpy, active_win, &attr) &&
            XTranslateCoordinates(dpy, active_win, RootWindow(dpy, screen), 0, 0, &ax, &ay, &child)) {
            int pet_cx = win_x + win_w / 2;
            int pet_cy = win_y + win_h / 2;
            if (pet_cx < ax || pet_cx > ax + attr.width || pet_cy < ay || pet_cy > ay + attr.height) {
                return false;
            }
        }
        return true;
    }

    void set_window_atoms() {
        // Never steal keyboard focus from the user's editor
        XWMHints* wm_hints = XAllocWMHints();
        if (wm_hints) {
            wm_hints->flags = InputHint;
            wm_hints->input = False;
            XSetWMHints(dpy, win, wm_hints);
            XFree(wm_hints);
        }

        // Explicit position & fixed-size hints so Mutter / KWin respect initial coordinates & size
        XSizeHints* size_hints = XAllocSizeHints();
        if (size_hints) {
            size_hints->flags = USPosition | PPosition | PSize | PMinSize | PMaxSize;
            size_hints->x = win_x;
            size_hints->y = win_y;
            size_hints->width = size_hints->min_width = size_hints->max_width = win_w;
            size_hints->height = size_hints->min_height = size_hints->max_height = win_h;
            XSetWMNormalHints(dpy, win, size_hints);
            XFree(size_hints);
        }

        // Mark as floating utility window to avoid GNOME Mutter stack_position assertions
        Atom wm_type = XInternAtom(dpy, "_NET_WM_WINDOW_TYPE", False);
        Atom type_utility = XInternAtom(dpy, "_NET_WM_WINDOW_TYPE_UTILITY", False);
        XChangeProperty(dpy, win, wm_type, XA_ATOM, 32, PropModeReplace,
                        reinterpret_cast<unsigned char*>(&type_utility), 1);

        // Borderless via Motif WM hints
        struct { unsigned long flags, functions, decorations; long input_mode; unsigned long status; } hints{2, 0, 0, 0, 0};
        Atom motif = XInternAtom(dpy, "_MOTIF_WM_HINTS", False);
        XChangeProperty(dpy, win, motif, motif, 32, PropModeReplace, reinterpret_cast<unsigned char*>(&hints), 5);

        Atom wm_state = XInternAtom(dpy, "_NET_WM_STATE", False);
        Atom atoms[4] = {
            XInternAtom(dpy, "_NET_WM_STATE_ABOVE", False),
            XInternAtom(dpy, "_NET_WM_STATE_STICKY", False),
            XInternAtom(dpy, "_NET_WM_STATE_SKIP_TASKBAR", False),
            XInternAtom(dpy, "_NET_WM_STATE_SKIP_PAGER", False),
        };
        XChangeProperty(dpy, win, wm_state, XA_ATOM, 32, PropModeReplace, reinterpret_cast<unsigned char*>(atoms), 4);
    }

    void request_ewmh_state_above() {
        Atom wm_state = XInternAtom(dpy, "_NET_WM_STATE", False);
        Atom above = XInternAtom(dpy, "_NET_WM_STATE_ABOVE", False);
        Atom sticky = XInternAtom(dpy, "_NET_WM_STATE_STICKY", False);
        XEvent ev{};
        ev.xclient.type = ClientMessage;
        ev.xclient.window = win;
        ev.xclient.message_type = wm_state;
        ev.xclient.format = 32;
        ev.xclient.data.l[0] = 1; // _NET_WM_STATE_ADD
        ev.xclient.data.l[1] = static_cast<long>(above);
        ev.xclient.data.l[2] = static_cast<long>(sticky);
        ev.xclient.data.l[3] = 1;
        XSendEvent(dpy, RootWindow(dpy, screen), False, SubstructureRedirectMask | SubstructureNotifyMask, &ev);
    }

    void update_input_shape() {
        // Click-through empty transparent margins via XShape
        Pixmap mask = XCreatePixmap(dpy, win, win_w, win_h, 1);
        GC gc = XCreateGC(dpy, mask, 0, nullptr);
        XSetForeground(dpy, gc, 0);
        XFillRectangle(dpy, mask, gc, 0, 0, win_w, win_h);
        XSetForeground(dpy, gc, 1);
        int cx = win_w / 2, cy = static_cast<int>(win_h * 0.58f);
        int r = static_cast<int>(std::min(win_w, win_h) * 0.40f);
        XFillArc(dpy, mask, gc, cx - r, cy - r, r * 2, r * 2, 0, 360 * 64);
        if (bub_tex && bub_w > 0 && bub_h > 0) {
            XFillRectangle(dpy, mask, gc, (win_w - bub_w) / 2, 2, bub_w, bub_h + 6);
        }
        XShapeCombineMask(dpy, win, ShapeInput, 0, 0, mask, ShapeSet);
        XFreeGC(dpy, gc);
        XFreePixmap(dpy, mask);
    }

    void refresh_display_hz(bool force = false) {
        auto now = std::chrono::steady_clock::now();
        if (!force && std::chrono::duration_cast<std::chrono::milliseconds>(now - last_hz_poll).count() < 1500) {
            return;
        }
        last_hz_poll = now;
        XRRScreenConfiguration* cfg = XRRGetScreenInfo(dpy, RootWindow(dpy, screen));
        if (cfg) {
            short rate = XRRConfigCurrentRate(cfg);
            if (rate >= 48 && rate <= 360) state.display_hz = rate;
            XRRFreeScreenConfigInfo(cfg);
        }
    }

    void cleanup() {
        if (egl_dpy != EGL_NO_DISPLAY) {
            eglMakeCurrent(egl_dpy, EGL_NO_SURFACE, EGL_NO_SURFACE, EGL_NO_CONTEXT);
            if (egl_surf != EGL_NO_SURFACE) {
                eglDestroySurface(egl_dpy, egl_surf);
                egl_surf = EGL_NO_SURFACE;
            }
            if (egl_ctx != EGL_NO_CONTEXT) {
                eglDestroyContext(egl_dpy, egl_ctx);
                egl_ctx = EGL_NO_CONTEXT;
            }
            eglTerminate(egl_dpy);
            egl_dpy = EGL_NO_DISPLAY;
        }
        if (dpy) {
            if (win) {
                XDestroyWindow(dpy, win);
                win = 0;
            }
            if (argb_cmap) {
                XFreeColormap(dpy, argb_cmap);
                argb_cmap = 0;
            }
            XCloseDisplay(dpy);
            dpy = nullptr;
        }
    }

    bool init() {
        XSetErrorHandler(x11_nonfatal_error_handler);
        dpy = XOpenDisplay(nullptr);
        if (!dpy) {
            std::printf("{\"event\":\"fallback_recommended\",\"reason\":\"no_x11_display\"}\n");
            std::fflush(stdout);
            return false;
        }
        screen = DefaultScreen(dpy);
        // Verify a compositing manager owns _NET_WM_CM_S<screen> (Wayland/XWayland always composites)
        {
            const char* wayland_dpy = std::getenv("WAYLAND_DISPLAY");
            bool is_wayland = (wayland_dpy && wayland_dpy[0] != '\0');
            if (!is_wayland) {
                char cm_atom_name[32]{};
                std::snprintf(cm_atom_name, sizeof(cm_atom_name), "_NET_WM_CM_S%d", screen);
                Atom cm_atom = XInternAtom(dpy, cm_atom_name, False);
                if (cm_atom != None && XGetSelectionOwner(dpy, cm_atom) == None) {
                    std::printf("{\"event\":\"fallback_recommended\",\"reason\":\"no_compositor\"}\n");
                    std::fflush(stdout);
                    return false;
                }
            }
        }
        if (!XMatchVisualInfo(dpy, screen, 32, TrueColor, &argb_vinfo)) {
            std::printf("{\"event\":\"fallback_recommended\",\"reason\":\"no_argb_visual\"}\n");
            std::fflush(stdout);
            return false;
        }

        argb_cmap = XCreateColormap(dpy, RootWindow(dpy, screen), argb_vinfo.visual, AllocNone);
        XSetWindowAttributes swa{};
        swa.colormap = argb_cmap;
        swa.background_pixel = 0;
        swa.border_pixel = 0;
        swa.event_mask = ExposureMask | ButtonPressMask | ButtonReleaseMask | PointerMotionMask |
                         EnterWindowMask | LeaveWindowMask | KeyPressMask | StructureNotifyMask;

        int sw = DisplayWidth(dpy, screen), sh = DisplayHeight(dpy, screen);
        int def_x = 0, def_y = 0, def_w = sw, def_h = sh;
        {
            int nmon = 0;
            if (XRRMonitorInfo* mons = XRRGetMonitors(dpy, RootWindow(dpy, screen), True, &nmon)) {
                const XRRMonitorInfo* chosen = nullptr;
                for (int i = 0; i < nmon; ++i) {
                    if (mons[i].primary) { chosen = &mons[i]; break; }
                }
                if (!chosen && nmon > 0) chosen = &mons[0];
                if (chosen && chosen->width > 0 && chosen->height > 0) {
                    def_x = chosen->x;
                    def_y = chosen->y;
                    def_w = chosen->width;
                    def_h = chosen->height;
                }
                XRRFreeMonitors(mons);
            }
        }
        ui_scale = detect_x11_ui_scale(dpy, screen);
        int saved_x = 0, saved_y = 0, saved_size = 1;
        bool has_saved = load_window_state(saved_x, saved_y, saved_size);
        state.size_idx = has_saved ? saved_size : 1;
        win_w = scaled_px(SIZE_PRESETS[state.size_idx].w);
        win_h = scaled_px(SIZE_PRESETS[state.size_idx].h);
        win_x = has_saved ? std::clamp(saved_x, 0, std::max(0, sw - win_w)) : (def_x + def_w - win_w - scaled_px(24));
        win_y = has_saved ? std::clamp(saved_y, 0, std::max(0, sh - win_h)) : (def_y + def_h - win_h - scaled_px(48));
        win = XCreateWindow(
            dpy, RootWindow(dpy, screen), win_x, win_y, win_w, win_h, 0,
            argb_vinfo.depth, InputOutput, argb_vinfo.visual,
            CWColormap | CWBackPixel | CWBorderPixel | CWEventMask, &swa);
        XStoreName(dpy, win, "Antigravity Pet");
        set_window_atoms();
        XMapWindow(dpy, win);
        XMoveWindow(dpy, win, win_x, win_y);
        request_ewmh_state_above();
        XFlush(dpy);

        egl_dpy = get_x11_egl_display(dpy);
        if (egl_dpy == EGL_NO_DISPLAY || !eglInitialize(egl_dpy, nullptr, nullptr)) {
            std::printf("{\"event\":\"fallback_recommended\",\"reason\":\"egl_init_failed\"}\n");
            std::fflush(stdout);
            return false;
        }
        eglBindAPI(EGL_OPENGL_ES_API);

        EGLConfig cfg{};
        if (!choose_argb_egl_config(egl_dpy, argb_vinfo.visualid, cfg)) {
            std::printf("{\"event\":\"fallback_recommended\",\"reason\":\"no_egl_config\"}\n");
            std::fflush(stdout);
            return false;
        }

        const EGLint ctx_attrs[] = {EGL_CONTEXT_CLIENT_VERSION, 3, EGL_NONE};
        egl_ctx = eglCreateContext(egl_dpy, cfg, EGL_NO_CONTEXT, ctx_attrs);
        egl_surf = eglCreateWindowSurface(egl_dpy, cfg, static_cast<EGLNativeWindowType>(win), nullptr);
        if (egl_ctx == EGL_NO_CONTEXT || egl_surf == EGL_NO_SURFACE ||
            !eglMakeCurrent(egl_dpy, egl_surf, egl_surf, egl_ctx)) {
            std::printf("{\"event\":\"fallback_recommended\",\"reason\":\"egl_context_failed\"}\n");
            std::fflush(stdout);
            return false;
        }
        eglSwapInterval(egl_dpy, 1);

        prog_prism = link_program(GLES_VS_PRISM, GLES_FS_PRISM);
        prog_ferro = link_program(GLES_VS_FERRO, GLES_FS_FERRO);
        prog_mobius = link_program(GLES_VS_MOBIUS, GLES_FS_MOBIUS);
        prog_gemini = link_program(GLES_VS_GEMINI, GLES_FS_GEMINI);
        prog_amb = link_program(GLES_VS_FULLSCREEN, GLES_FS_AMBIENT);
        prog_orb = link_program(GLES_VS_ORBITER, GLES_FS_ORBITER);
        prog_bub = link_program(GLES_VS_BUBBLE, GLES_FS_BUBBLE);
        prog_pix = link_program(GLES_VS_FULLSCREEN, GLES_FS_PIXEL2D);
        prog_sprite = link_program(GLES_VS_FULLSCREEN, GLES_FS_SPRITE2D);
        if (!prog_prism || !prog_ferro || !prog_mobius || !prog_gemini ||
            !prog_amb || !prog_orb || !prog_bub || !prog_pix || !prog_sprite) {
            std::printf("{\"event\":\"fallback_recommended\",\"reason\":\"gl_shader_failed\"}\n");
            std::fflush(stdout);
            return false;
        }
        loc_prism.cache(prog_prism);
        loc_ferro.cache(prog_ferro);
        loc_mobius.cache(prog_mobius);
        loc_gemini.cache(prog_gemini);
        loc_a0 = glGetUniformLocation(prog_amb, "uA0");
        loc_a1 = glGetUniformLocation(prog_amb, "uA1");
        loc_a2 = glGetUniformLocation(prog_amb, "uA2");
        loc_q0 = glGetUniformLocation(prog_pix, "uQ0");
        loc_q1 = glGetUniformLocation(prog_pix, "uQ1");
        loc_q2 = glGetUniformLocation(prog_pix, "uQ2");
        loc_q3 = glGetUniformLocation(prog_pix, "uQ3");
        loc_s0 = glGetUniformLocation(prog_sprite, "s0");
        loc_s1 = glGetUniformLocation(prog_sprite, "s1");
        loc_s2 = glGetUniformLocation(prog_sprite, "s2");
        loc_s3 = glGetUniformLocation(prog_sprite, "s3");
        loc_s4 = glGetUniformLocation(prog_sprite, "s4");
        loc_sprite_tex = glGetUniformLocation(prog_sprite, "uSpriteTex");
        loc_bub_rect = glGetUniformLocation(prog_bub, "uRect");
        loc_bub_tex = glGetUniformLocation(prog_bub, "uTex");

        glGenVertexArrays(1, &dummy_vao);
        glGenVertexArrays(1, &orb_vao);
        glGenBuffers(1, &orb_vbo);
        glBindVertexArray(orb_vao);
        glBindBuffer(GL_ARRAY_BUFFER, orb_vbo);
        glBufferData(GL_ARRAY_BUFFER, sizeof(OrbiterInstance) * 10, nullptr, GL_DYNAMIC_DRAW);
        for (int i = 0; i < 3; ++i) {
            glEnableVertexAttribArray(i);
            glVertexAttribPointer(i, 4, GL_FLOAT, GL_FALSE, sizeof(OrbiterInstance), reinterpret_cast<void*>(i * 16));
            glVertexAttribDivisor(i, 1);
        }
        glBindVertexArray(0);

        refresh_display_hz(true);
        state.sync_pixel_morph_immediate();
        update_input_shape();
        return true;
    }

    const GpuMesh& get_mesh(PetId pet, bool hi) {
        std::string key = std::string(pet_id_str(pet)) + (hi ? "_hi" : "_lo");
        auto it = meshes.find(key);
        if (it != meshes.end()) return it->second;

        MeshData md;
        if (pet == PetId::Prism) md = hi ? build_prism_mesh(44, 144) : build_prism_mesh(28, 96);
        else if (pet == PetId::Ferro) md = hi ? build_ferro_mesh(56, 72) : build_ferro_mesh(36, 48);
        else if (pet == PetId::Mobius) md = hi ? build_mobius_mesh(168, 24, 24, 36) : build_mobius_mesh(108, 16, 18, 28);
        else md = hi ? build_gemini_mesh(34, 176) : build_gemini_mesh(22, 112);

        GpuMesh gm{};
        glGenVertexArrays(1, &gm.vao);
        glGenBuffers(1, &gm.vbo);
        glGenBuffers(1, &gm.ibo);
        glBindVertexArray(gm.vao);
        glBindBuffer(GL_ARRAY_BUFFER, gm.vbo);
        glBufferData(GL_ARRAY_BUFFER, md.vertices.size() * sizeof(MeshVertex), md.vertices.data(), GL_STATIC_DRAW);
        glEnableVertexAttribArray(0); glVertexAttribPointer(0, 3, GL_FLOAT, GL_FALSE, sizeof(MeshVertex), reinterpret_cast<void*>(0));
        glEnableVertexAttribArray(1); glVertexAttribPointer(1, 3, GL_FLOAT, GL_FALSE, sizeof(MeshVertex), reinterpret_cast<void*>(16));
        glEnableVertexAttribArray(2); glVertexAttribPointer(2, 4, GL_FLOAT, GL_FALSE, sizeof(MeshVertex), reinterpret_cast<void*>(32));
        glBindBuffer(GL_ELEMENT_ARRAY_BUFFER, gm.ibo);
        glBufferData(GL_ELEMENT_ARRAY_BUFFER, md.indices.size() * sizeof(uint32_t), md.indices.data(), GL_STATIC_DRAW);
        glBindVertexArray(0);
        gm.index_count = static_cast<GLsizei>(md.indices.size());
        gm.tris = md.triangle_count();
        return meshes.emplace(key, gm).first->second;
    }

    void ensure_bubble_texture(const std::optional<BubbleSpec>& spec) {
        if (!spec) {
            if (bub_tex) { glDeleteTextures(1, &bub_tex); bub_tex = 0; bub_w = bub_h = 0; update_input_shape(); }
            cached_bubble.reset();
            return;
        }
        if (cached_bubble && *cached_bubble == *spec && bub_tex) return;
        cached_bubble = spec;

        // Measure CJK text with Pango + render crisp rounded pill with Cairo (ONLY on text/theme change!)
        int pad_x = scaled_px(9), pad_y = scaled_px(4), margin = scaled_px(3);
        int max_text_w = std::max(scaled_px(24), win_w - (pad_x + margin) * 2);
        cairo_surface_t* tmp = cairo_image_surface_create(CAIRO_FORMAT_ARGB32, 1, 1);
        cairo_t* tc = cairo_create(tmp);
        PangoLayout* lay = pango_cairo_create_layout(tc);
        char font_buf[64]{};
        std::snprintf(font_buf, sizeof(font_buf), "Sans SemiBold %.1f", 9.0f * ui_scale);
        PangoFontDescription* fd = pango_font_description_from_string(font_buf);
        pango_layout_set_font_description(lay, fd);
        pango_layout_set_ellipsize(lay, PANGO_ELLIPSIZE_END);
        pango_layout_set_width(lay, max_text_w * PANGO_SCALE);
        pango_layout_set_text(lay, spec->text.c_str(), -1);
        int tw = 0, th = 0;
        pango_layout_get_pixel_size(lay, &tw, &th);
        g_object_unref(lay); cairo_destroy(tc); cairo_surface_destroy(tmp);

        bub_w = std::min(win_w, std::max(scaled_px(28), std::min(tw, max_text_w) + (pad_x + margin) * 2));
        bub_h = std::max(scaled_px(18), th + (pad_y + margin) * 2);

        cairo_surface_t* surf = cairo_image_surface_create(CAIRO_FORMAT_ARGB32, bub_w, bub_h);
        cairo_t* cr = cairo_create(surf);
        double x = margin, y = margin, w = bub_w - margin * 2.0, h = bub_h - margin * 2.0, r = h * 0.5;
        cairo_new_sub_path(cr);
        cairo_arc(cr, x + w - r, y + r, r, -M_PI * 0.5, M_PI * 0.5);
        cairo_arc(cr, x + r, y + r, r, M_PI * 0.5, M_PI * 1.5);
        cairo_close_path(cr);

        if (spec->tone == BubbleTone::Attention) cairo_set_source_rgba(cr, spec->dark ? 0.16 : 1.0, spec->dark ? 0.12 : 0.98, spec->dark ? 0.06 : 0.93, 0.96);
        else if (spec->tone == BubbleTone::Celebrate) cairo_set_source_rgba(cr, spec->dark ? 0.06 : 0.93, spec->dark ? 0.17 : 0.99, spec->dark ? 0.12 : 0.96, 0.96);
        else if (spec->tone == BubbleTone::Error) cairo_set_source_rgba(cr, spec->dark ? 0.19 : 1.0, spec->dark ? 0.08 : 0.95, spec->dark ? 0.09 : 0.95, 0.96);
        else cairo_set_source_rgba(cr, spec->dark ? 0.09 : 1.0, spec->dark ? 0.11 : 1.0, spec->dark ? 0.15 : 1.0, 0.95);
        cairo_fill_preserve(cr);

        if (spec->tone == BubbleTone::Attention) cairo_set_source_rgba(cr, spec->dark ? 0.96 : 0.85, spec->dark ? 0.62 : 0.47, spec->dark ? 0.04 : 0.02, 0.92);
        else if (spec->tone == BubbleTone::Celebrate) cairo_set_source_rgba(cr, spec->dark ? 0.20 : 0.05, spec->dark ? 0.83 : 0.65, spec->dark ? 0.60 : 0.42, 0.92);
        else if (spec->tone == BubbleTone::Error) cairo_set_source_rgba(cr, spec->dark ? 0.97 : 0.86, spec->dark ? 0.44 : 0.15, spec->dark ? 0.44 : 0.15, 0.92);
        else cairo_set_source_rgba(cr, spec->dark ? 0.27 : 0.82, spec->dark ? 0.32 : 0.86, spec->dark ? 0.42 : 0.92, 0.95);
        cairo_set_line_width(cr, (spec->tone == BubbleTone::Normal ? 1.0 : 1.4) * ui_scale);
        cairo_stroke(cr);

        PangoLayout* dl = pango_cairo_create_layout(cr);
        pango_layout_set_font_description(dl, fd);
        pango_layout_set_ellipsize(dl, PANGO_ELLIPSIZE_END);
        pango_layout_set_width(dl, max_text_w * PANGO_SCALE);
        pango_layout_set_text(dl, spec->text.c_str(), -1);
        int dtw = 0, dth = 0;
        pango_layout_get_pixel_size(dl, &dtw, &dth);
        if (spec->tone == BubbleTone::Attention) cairo_set_source_rgb(cr, spec->dark ? 0.99 : 0.57, spec->dark ? 0.88 : 0.25, spec->dark ? 0.28 : 0.05);
        else if (spec->tone == BubbleTone::Celebrate) cairo_set_source_rgb(cr, spec->dark ? 0.65 : 0.03, spec->dark ? 0.95 : 0.40, spec->dark ? 0.82 : 0.26);
        else if (spec->tone == BubbleTone::Error) cairo_set_source_rgb(cr, spec->dark ? 1.0 : 0.60, spec->dark ? 0.79 : 0.11, spec->dark ? 0.79 : 0.11);
        else cairo_set_source_rgb(cr, spec->dark ? 0.93 : 0.09, spec->dark ? 0.95 : 0.13, spec->dark ? 0.99 : 0.20);
        cairo_move_to(cr, (bub_w - dtw) * 0.5, (bub_h - dth) * 0.5);
        pango_cairo_show_layout(cr, dl);
        g_object_unref(dl);
        pango_font_description_free(fd);
        cairo_surface_flush(surf);

        // Convert Cairo premultiplied BGRA -> GL premultiplied RGBA
        std::vector<uint8_t> rgba(bub_w * bub_h * 4);
        const uint8_t* src = cairo_image_surface_get_data(surf);
        for (int i = 0; i < bub_w * bub_h; ++i) {
            rgba[i * 4 + 0] = src[i * 4 + 2];
            rgba[i * 4 + 1] = src[i * 4 + 1];
            rgba[i * 4 + 2] = src[i * 4 + 0];
            rgba[i * 4 + 3] = src[i * 4 + 3];
        }
        cairo_destroy(cr);
        cairo_surface_destroy(surf);

        if (!bub_tex) glGenTextures(1, &bub_tex);
        glBindTexture(GL_TEXTURE_2D, bub_tex);
        glTexParameteri(GL_TEXTURE_2D, GL_TEXTURE_MIN_FILTER, GL_LINEAR);
        glTexParameteri(GL_TEXTURE_2D, GL_TEXTURE_MAG_FILTER, GL_LINEAR);
        glTexParameteri(GL_TEXTURE_2D, GL_TEXTURE_WRAP_S, GL_CLAMP_TO_EDGE);
        glTexParameteri(GL_TEXTURE_2D, GL_TEXTURE_WRAP_T, GL_CLAMP_TO_EDGE);
        glTexImage2D(GL_TEXTURE_2D, 0, GL_RGBA, bub_w, bub_h, 0, GL_RGBA, GL_UNSIGNED_BYTE, rgba.data());
        update_input_shape();
    }

    void sample_cursor_gaze() {
        bool is_pure_2d = (state.power_tier == PowerTier::Battery && !state.is_morphing());
        if (!dpy || hidden_for_fullscreen || state.dragging_orbit || is_pure_2d) {
            state.update_cursor_gaze(0.0f, 0.0f, false);
            return;
        }
        Window root_ret = None, child_ret = None;
        int root_x = 0, root_y = 0, wx = 0, wy = 0;
        unsigned int mask = 0;
        if (!XQueryPointer(dpy, RootWindow(dpy, screen), &root_ret, &child_ret, &root_x, &root_y, &wx, &wy, &mask)) {
            state.update_cursor_gaze(0.0f, 0.0f, false);
            return;
        }
        float cx = static_cast<float>(win_x) + static_cast<float>(win_w) * 0.5f;
        float cy = static_cast<float>(win_y) + static_cast<float>(win_h) * 0.58f;
        float dx = static_cast<float>(root_x) - cx;
        float dy = cy - static_cast<float>(root_y); // Y-up for 3D gaze
        float dist = std::hypot(dx, dy);
        float radius = 120.0f * ui_scale;
        if (dist < radius) {
            float edge_fade = smoothstep(radius, radius * 0.42f, dist);
            float norm_span = std::max(1.0f, 72.0f * ui_scale);
            float nx = clampf(dx / norm_span, -1.0f, 1.0f) * edge_fade;
            float ny = clampf(dy / norm_span, -1.0f, 1.0f) * edge_fade;
            state.update_cursor_gaze(nx, ny, true);
        } else {
            state.update_cursor_gaze(0.0f, 0.0f, false);
        }
    }

    bool decode_png_bytes_to_gl(const unsigned char* bytes, size_t len, LinuxSpriteEntry& out) {
        if (!bytes || len == 0) return false;
        struct MemReader { const unsigned char* ptr; size_t rem; };
        MemReader mr{bytes, len};
        auto read_cb = [](void* closure, unsigned char* dst, unsigned int length) -> cairo_status_t {
            auto* r = static_cast<MemReader*>(closure);
            if (length > r->rem) return CAIRO_STATUS_READ_ERROR;
            std::memcpy(dst, r->ptr, length);
            r->ptr += length;
            r->rem -= length;
            return CAIRO_STATUS_SUCCESS;
        };
        cairo_surface_t* surf = cairo_image_surface_create_from_png_stream(read_cb, &mr);
        if (!surf || cairo_surface_status(surf) != CAIRO_STATUS_SUCCESS) {
            if (surf) cairo_surface_destroy(surf);
            return false;
        }
        int w = cairo_image_surface_get_width(surf);
        int h = cairo_image_surface_get_height(surf);
        if (w <= 0 || h <= 0 || w > 4096 || h > 4096) {
            cairo_surface_destroy(surf);
            return false;
        }
        cairo_surface_t* argb = cairo_image_surface_create(CAIRO_FORMAT_ARGB32, w, h);
        cairo_t* cr = cairo_create(argb);
        cairo_set_operator(cr, CAIRO_OPERATOR_SOURCE);
        cairo_set_source_surface(cr, surf, 0, 0);
        cairo_paint(cr);
        cairo_destroy(cr);
        cairo_surface_destroy(surf);
        cairo_surface_flush(argb);

        const unsigned char* src = cairo_image_surface_get_data(argb);
        int stride = cairo_image_surface_get_stride(argb);
        std::vector<unsigned char> rgba(static_cast<size_t>(w) * h * 4);
        for (int y = 0; y < h; ++y) {
            const uint32_t* row_p = reinterpret_cast<const uint32_t*>(src + y * stride);
            unsigned char* dst = rgba.data() + static_cast<size_t>(y) * w * 4;
            for (int x = 0; x < w; ++x) {
                uint32_t px = row_p[x];
                unsigned int a = (px >> 24) & 0xFFu;
                unsigned int r = (px >> 16) & 0xFFu;
                unsigned int g = (px >> 8)  & 0xFFu;
                unsigned int b = px & 0xFFu;
                // Un-premultiply Cairo ARGB32 into straight RGBA for clean shader filtering/tinting
                if (a > 0 && a < 255) {
                    r = std::min(255u, (r * 255u + a / 2) / a);
                    g = std::min(255u, (g * 255u + a / 2) / a);
                    b = std::min(255u, (b * 255u + a / 2) / a);
                }
                dst[x * 4 + 0] = static_cast<unsigned char>(r);
                dst[x * 4 + 1] = static_cast<unsigned char>(g);
                dst[x * 4 + 2] = static_cast<unsigned char>(b);
                dst[x * 4 + 3] = static_cast<unsigned char>(a);
            }
        }
        cairo_surface_destroy(argb);

        if (out.tex) glDeleteTextures(1, &out.tex);
        glGenTextures(1, &out.tex);
        glBindTexture(GL_TEXTURE_2D, out.tex);
        glTexParameteri(GL_TEXTURE_2D, GL_TEXTURE_MIN_FILTER, GL_LINEAR);
        glTexParameteri(GL_TEXTURE_2D, GL_TEXTURE_MAG_FILTER, GL_LINEAR);
        glTexParameteri(GL_TEXTURE_2D, GL_TEXTURE_WRAP_S, GL_CLAMP_TO_EDGE);
        glTexParameteri(GL_TEXTURE_2D, GL_TEXTURE_WRAP_T, GL_CLAMP_TO_EDGE);
        glPixelStorei(GL_UNPACK_ALIGNMENT, 1);
        glTexImage2D(GL_TEXTURE_2D, 0, GL_RGBA, w, h, 0, GL_RGBA, GL_UNSIGNED_BYTE, rgba.data());

        double ratio = static_cast<double>(w) / static_cast<double>(h);
        bool is_atlas = (ratio >= 1.65 && ratio <= 2.35);
        out.cols = is_atlas ? 4 : 1;
        out.rows = is_atlas ? 2 : 1;
        return true;
    }

    LinuxSpriteEntry* get_sprite_entry(PetId p) {
        int idx = sprite_pet_index(p);
        if (idx < 0 || idx >= 4) return nullptr;
        if (state.custom_sprite_dirty) {
            for (auto& e : sprite_entries) {
                if (e.tex) { glDeleteTextures(1, &e.tex); e.tex = 0; }
            }
            state.custom_sprite_dirty = false;
        }
        if (sprite_entries[idx].tex) return &sprite_entries[idx];

        std::vector<std::string> candidates;
        if (!state.custom_sprite_paths[idx].empty()) candidates.push_back(state.custom_sprite_paths[idx]);
        if (!custom_sprites_dir.empty()) {
            std::string pid = pet_id_str(p);
            candidates.push_back(custom_sprites_dir + "/" + pid + "/atlas.png");
            candidates.push_back(custom_sprites_dir + "/" + pid + ".png");
        }
        for (const auto& cand : candidates) {
            std::ifstream in(cand, std::ios::binary);
            if (!in) continue;
            std::vector<unsigned char> buf((std::istreambuf_iterator<char>(in)), std::istreambuf_iterator<char>());
            if (!buf.empty() && decode_png_bytes_to_gl(buf.data(), buf.size(), sprite_entries[idx])) {
                return &sprite_entries[idx];
            }
        }
        auto emb = embedded_sprite_png(pet_id_str(p));
        if (emb.data && emb.len > 0 && decode_png_bytes_to_gl(emb.data, emb.len, sprite_entries[idx])) {
            return &sprite_entries[idx];
        }
        return nullptr;
    }

    void render_frame() {
        auto now = std::chrono::steady_clock::now();
        float dt = std::min(0.05f, std::chrono::duration<float>(now - last_frame).count());
        last_frame = now;
        sample_cursor_gaze();
        state.step(dt);

        float aspect = std::max(0.2f, static_cast<float>(win_w) / static_cast<float>(win_h));
        AmbientUniforms amb_u{};
        PetUniforms pet_u{};
        PixelUniforms pix_u{};
        FrameDrawPlan plan = state.build_frame_uniforms(aspect, PET_CENTER_NDC_Y, false, amb_u, pet_u, &pix_u);
        state.compute_orbiters(aspect, PET_CENTER_NDC_Y, back_insts, front_insts);
        ensure_bubble_texture(state.active_bubble());
        float morph = state.eased_pixel_morph();

        glViewport(0, 0, win_w, win_h);
        glClearColor(0, 0, 0, 0);
        glClear(GL_COLOR_BUFFER_BIT | GL_DEPTH_BUFFER_BIT);
        glFrontFace(GL_CCW);
        glEnable(GL_BLEND);
        glBlendFunc(GL_ONE, GL_ONE_MINUS_SRC_ALPHA);

        // Pass 1: Ambient shadow & rings
        glDisable(GL_DEPTH_TEST);
        glDisable(GL_CULL_FACE);
        glUseProgram(prog_amb);
        glUniform4fv(loc_a0, 1, amb_u.a0);
        glUniform4fv(loc_a1, 1, amb_u.a1);
        glUniform4fv(loc_a2, 1, amb_u.a2);
        glBindVertexArray(dummy_vao);
        glDrawArrays(GL_TRIANGLES, 0, 6);

        auto draw_orbiters = [&](const std::vector<OrbiterInstance>& list) {
            if (list.empty()) return;
            glUseProgram(prog_orb);
            glBindVertexArray(orb_vao);
            glBindBuffer(GL_ARRAY_BUFFER, orb_vbo);
            glBufferSubData(GL_ARRAY_BUFFER, 0, list.size() * sizeof(OrbiterInstance), list.data());
            glDrawArraysInstanced(GL_TRIANGLES, 0, 6, static_cast<GLsizei>(list.size()));
        };

        // Pass 2: Back orbiters
        draw_orbiters(back_insts);

        // Pass 3: Render either High-DPI 2D Chibi Sprite Pet OR 3D/2D Geometric Pet
        if (is_sprite_pet(plan.draw_pet) && !plan.show_orb_only) {
            if (auto* sp = get_sprite_entry(plan.draw_pet); sp && sp->tex && prog_sprite) {
                SpriteUniforms sp_u{};
                state.build_sprite_uniforms(aspect, PET_CENTER_NDC_Y, sp->cols, sp->rows, sp_u);
                glDisable(GL_DEPTH_TEST);
                glDisable(GL_CULL_FACE);
                glUseProgram(prog_sprite);
                glUniform4fv(loc_s0, 1, sp_u.s0);
                glUniform4fv(loc_s1, 1, sp_u.s1);
                glUniform4fv(loc_s2, 1, sp_u.s2);
                glUniform4fv(loc_s3, 1, sp_u.s3);
                glUniform4fv(loc_s4, 1, sp_u.s4);
                glActiveTexture(GL_TEXTURE0);
                glBindTexture(GL_TEXTURE_2D, sp->tex);
                glUniform1i(loc_sprite_tex, 0);
                glBindVertexArray(dummy_vao);
                glDrawArrays(GL_TRIANGLES, 0, 6);
            }
        } else {
        // Pass 3a: Active 3D Pet (mutually exclusive with transition orb — zero depth fighting!)
        if (morph < 0.999f) {
            bool hi = (state.power_tier == PowerTier::Ac || morph < 0.999f);
            PetId mesh_pet = plan.show_orb_only ? PetId::Ferro : plan.draw_pet;
            const auto& mesh = get_mesh(mesh_pet, hi);
            GLuint prog = prog_prism;
            const PetProgLocs* locs = &loc_prism;
            if (plan.show_orb_only || mesh_pet == PetId::Ferro) { prog = prog_ferro; locs = &loc_ferro; }
            else if (mesh_pet == PetId::Mobius) { prog = prog_mobius; locs = &loc_mobius; }
            else if (mesh_pet == PetId::Gemini) { prog = prog_gemini; locs = &loc_gemini; }
            glEnable(GL_DEPTH_TEST);
            if (plan.show_orb_only || mesh_pet == PetId::Ferro) glEnable(GL_CULL_FACE); else glDisable(GL_CULL_FACE);
            glUseProgram(prog);
            glUniformMatrix4fv(locs->proj, 1, GL_FALSE, pet_u.proj);
            glUniformMatrix4fv(locs->model, 1, GL_FALSE, pet_u.model);
            glUniform4fv(locs->norm_c0, 1, pet_u.norm_c0);
            glUniform4fv(locs->norm_c1, 1, pet_u.norm_c1);
            glUniform4fv(locs->norm_c2, 1, pet_u.norm_c2);
            glUniform4fv(locs->p0, 1, pet_u.p0);
            glUniform4fv(locs->p1, 1, pet_u.p1);
            glUniform4fv(locs->p2, 1, pet_u.p2);
            glUniform4fv(locs->p3, 1, pet_u.p3);
            glUniform4fv(locs->p4, 1, pet_u.p4);
            glUniform4fv(locs->p5, 1, pet_u.p5);
            glBindVertexArray(mesh.vao);
            glDrawElements(GL_TRIANGLES, mesh.index_count, GL_UNSIGNED_INT, nullptr);
        }

        // Pass 3b: Ultra-low-power 2D Pixel Art Sprite (+ Scanline during 3D <-> 2D morph)
        if (morph > 0.001f) {
            glDisable(GL_DEPTH_TEST);
            glDisable(GL_CULL_FACE);
            glUseProgram(prog_pix);
            glUniform4fv(loc_q0, 1, pix_u.q0);
            glUniform4fv(loc_q1, 1, pix_u.q1);
            glUniform4fv(loc_q2, 1, pix_u.q2);
            glUniform4fv(loc_q3, 1, pix_u.q3);
            glBindVertexArray(dummy_vao);
            glDrawArrays(GL_TRIANGLES, 0, 6);
        }
        }

        // Pass 4: Front orbiters
        glDisable(GL_DEPTH_TEST);
        glDisable(GL_CULL_FACE);
        draw_orbiters(front_insts);

        // Pass 5: Cached Pango/Cairo Bubble Pill
        if (bub_tex) {
            float bw_ndc = (static_cast<float>(bub_w) / static_cast<float>(win_w)) * 2.0f;
            float bh_ndc = (static_cast<float>(bub_h) / static_cast<float>(win_h)) * 2.0f;
            float top = 0.98f, bot = top - bh_ndc, hw = std::min(0.98f, bw_ndc * 0.5f);
            float rect[4] = {-hw, bot, hw, top};
            glUseProgram(prog_bub);
            glUniform4fv(loc_bub_rect, 1, rect);
            glActiveTexture(GL_TEXTURE0);
            glBindTexture(GL_TEXTURE_2D, bub_tex);
            glUniform1i(loc_bub_tex, 0);
            glBindVertexArray(dummy_vao);
            glDrawArrays(GL_TRIANGLES, 0, 6);
        }

        if (!eglSwapBuffers(egl_dpy, egl_surf)) {
            if (eglGetError() == EGL_CONTEXT_LOST) {
                std::printf("{\"event\":\"fallback_recommended\",\"reason\":\"egl_context_lost\"}\n");
                std::fflush(stdout);
                running = false;
            }
        }
    }

    void start_wm_move(int root_x, int root_y) {
        XUngrabPointer(dpy, CurrentTime);
        XEvent ev{};
        ev.xclient.type = ClientMessage;
        ev.xclient.window = win;
        ev.xclient.message_type = XInternAtom(dpy, "_NET_WM_MOVERESIZE", False);
        ev.xclient.format = 32;
        ev.xclient.data.l[0] = root_x;
        ev.xclient.data.l[1] = root_y;
        ev.xclient.data.l[2] = 8; // _NET_WM_MOVERESIZE_MOVE
        ev.xclient.data.l[3] = Button1;
        ev.xclient.data.l[4] = 1;
        XSendEvent(dpy, RootWindow(dpy, screen), False, SubstructureRedirectMask | SubstructureNotifyMask, &ev);
        XFlush(dpy);
    }

    void apply_size(int idx) {
        state.size_idx = std::clamp(idx, 0, static_cast<int>(SIZE_PRESETS.size()) - 1);
        win_w = scaled_px(SIZE_PRESETS[state.size_idx].w);
        win_h = scaled_px(SIZE_PRESETS[state.size_idx].h);
        set_window_atoms();
        XResizeWindow(dpy, win, win_w, win_h);
        cached_bubble.reset();
        state.show_temp_bubble(size_label(state.size_idx, state.locale), 1.3f);
        update_input_shape();
        save_window_state();
    }

    void show_context_menu(int root_x, int root_y) {
        enum MenuId {
            M_NONE = 0, M_SEP,
            M_PET_PRISM, M_PET_GEMINI, M_PET_FERRO, M_PET_MOBIUS,
            M_PET_GEMINICHAN, M_PET_NEKOCHAN, M_PET_SHIBACHAN, M_PET_GHOSTCHAN,
            M_SZ_0, M_SZ_1, M_SZ_2,
            M_PWR_AUTO, M_PWR_3D, M_PWR_2D,
            M_FLIP_ANGLE, M_OPEN_HOST, M_QUIT
        };
        struct MenuItem { MenuId id; std::string label; bool checked = false; };
        PetLocale loc = state.locale;
        int hz = std::max(60, state.display_hz);
        std::string auto_lbl = (loc == PetLocale::En)
            ? (state.power_tier == PowerTier::Ac ? "System (3D)" : "System (2D)")
            : (loc == PetLocale::ZhHant
                ? (state.power_tier == PowerTier::Ac ? "跟隨系統（目前 3D）" : "跟隨系統（目前 2D）")
                : (state.power_tier == PowerTier::Ac ? "跟随系统（当前 3D）" : "跟随系统（当前 2D）"));
        std::string ac_lbl = (loc == PetLocale::En)
            ? ("3D Graphics (" + std::to_string(hz) + "Hz)")
            : ("3D 光影（" + std::to_string(hz) + "Hz）");
        std::string bat_lbl = (loc == PetLocale::En) ? "2D Pixel Saver"
            : (loc == PetLocale::ZhHant ? "2D 像素省電" : "2D 像素省电");

        std::vector<MenuItem> items;
        items.push_back({M_PET_PRISM,  pet_display_name(PetId::Prism, loc),  state.pet == PetId::Prism});
        items.push_back({M_PET_GEMINI, pet_display_name(PetId::Gemini, loc), state.pet == PetId::Gemini});
        items.push_back({M_PET_FERRO,  pet_display_name(PetId::Ferro, loc),  state.pet == PetId::Ferro});
        items.push_back({M_PET_MOBIUS, pet_display_name(PetId::Mobius, loc), state.pet == PetId::Mobius});
        if (state.dev_mode) {
            items.push_back({M_SEP, "", false});
            items.push_back({M_PET_GEMINICHAN, pet_display_name(PetId::GeminiChan, loc), state.pet == PetId::GeminiChan});
            items.push_back({M_PET_NEKOCHAN,   pet_display_name(PetId::NekoChan, loc),   state.pet == PetId::NekoChan});
            items.push_back({M_PET_SHIBACHAN,  pet_display_name(PetId::ShibaChan, loc),  state.pet == PetId::ShibaChan});
            items.push_back({M_PET_GHOSTCHAN,  pet_display_name(PetId::GhostChan, loc),  state.pet == PetId::GhostChan});
        }
        items.push_back({M_SEP, "", false});
        items.push_back({M_SZ_0, size_label(0, loc), state.size_idx == 0});
        items.push_back({M_SZ_1, size_label(1, loc), state.size_idx == 1});
        items.push_back({M_SZ_2, size_label(2, loc), state.size_idx == 2});
        items.push_back({M_SEP, "", false});
        items.push_back({M_PWR_AUTO, auto_lbl, !state.power_manual});
        items.push_back({M_PWR_3D, ac_lbl, state.power_manual && state.power_tier == PowerTier::Ac});
        items.push_back({M_PWR_2D, bat_lbl, state.power_manual && state.power_tier == PowerTier::Battery});
        if (state.pet == PetId::Prism && state.power_tier != PowerTier::Battery) {
            items.push_back({M_SEP, "", false});
            items.push_back({M_FLIP_ANGLE,
                loc == PetLocale::En ? "Side \xE2\x86\x94 Gemini View"
                : (loc == PetLocale::ZhHant ? "切換 側視角 \xE2\x86\x94 Gemini 視角" : "切换 侧视角 \xE2\x86\x94 Gemini 视角"),
                false});
        }
        items.push_back({M_SEP, "", false});
        items.push_back({M_OPEN_HOST,
            loc == PetLocale::En ? "Open Antigravity" : (loc == PetLocale::ZhHant ? "開啟 Antigravity" : "打开 Antigravity"),
            false});
        items.push_back({M_QUIT,
            loc == PetLocale::En ? "Quit Pet" : (loc == PetLocale::ZhHant ? "結束桌寵" : "退出桌宠"),
            false});

        const int item_h = scaled_px(26), sep_h = scaled_px(9), pad_y = scaled_px(6), menu_w = scaled_px(196);
        std::vector<int> item_y(items.size(), 0);
        int menu_h = pad_y;
        for (size_t i = 0; i < items.size(); ++i) {
            item_y[i] = menu_h;
            menu_h += (items[i].id == M_SEP) ? sep_h : item_h;
        }
        menu_h += pad_y;

        int sw = DisplayWidth(dpy, screen), sh = DisplayHeight(dpy, screen);
        int mx = std::clamp(root_x, 4, std::max(4, sw - menu_w - 4));
        int my = std::clamp(root_y, 4, std::max(4, sh - menu_h - 4));
        if (root_y + menu_h > sh - 4 && root_y - menu_h >= 4) my = root_y - menu_h;

        XSetWindowAttributes swa{};
        swa.colormap = argb_cmap;
        swa.background_pixel = 0;
        swa.border_pixel = 0;
        swa.override_redirect = True;
        swa.event_mask = ExposureMask | PointerMotionMask | ButtonPressMask | ButtonReleaseMask | KeyPressMask | LeaveWindowMask;
        Window menu_win = XCreateWindow(
            dpy, RootWindow(dpy, screen), mx, my, menu_w, menu_h, 0,
            argb_vinfo.depth, InputOutput, argb_vinfo.visual,
            CWColormap | CWBackPixel | CWBorderPixel | CWOverrideRedirect | CWEventMask, &swa);
        XMapRaised(dpy, menu_win);
        XFlush(dpy);

        cairo_surface_t* csurf = cairo_xlib_surface_create(dpy, menu_win, argb_vinfo.visual, menu_w, menu_h);
        char menu_font_buf[64]{};
        std::snprintf(menu_font_buf, sizeof(menu_font_buf), "Sans %.1f", 9.5f * ui_scale);
        PangoFontDescription* fd = pango_font_description_from_string(menu_font_buf);

        auto draw_menu = [&](int hover_idx) {
            cairo_t* cr = cairo_create(csurf);
            cairo_set_operator(cr, CAIRO_OPERATOR_SOURCE);
            cairo_set_source_rgba(cr, 0, 0, 0, 0);
            cairo_paint(cr);
            cairo_set_operator(cr, CAIRO_OPERATOR_OVER);

            const bool dk = state.dark;
            double sc = static_cast<double>(ui_scale);
            double r = 9.0 * sc, x0 = 1.0 * sc, y0 = 1.0 * sc, w0 = menu_w - 2.0 * sc, h0 = menu_h - 2.0 * sc;
            cairo_new_sub_path(cr);
            cairo_arc(cr, x0 + w0 - r, y0 + r, r, -M_PI * 0.5, 0.0);
            cairo_arc(cr, x0 + w0 - r, y0 + h0 - r, r, 0.0, M_PI * 0.5);
            cairo_arc(cr, x0 + r, y0 + h0 - r, r, M_PI * 0.5, M_PI);
            cairo_arc(cr, x0 + r, y0 + r, r, M_PI, M_PI * 1.5);
            cairo_close_path(cr);
            cairo_set_source_rgba(cr, dk ? 0.11 : 0.99, dk ? 0.13 : 0.99, dk ? 0.17 : 1.0, 0.97);
            cairo_fill_preserve(cr);
            cairo_set_source_rgba(cr, dk ? 0.28 : 0.80, dk ? 0.33 : 0.84, dk ? 0.42 : 0.90, 0.95);
            cairo_set_line_width(cr, 1.0 * sc);
            cairo_stroke(cr);

            PangoLayout* lay = pango_cairo_create_layout(cr);
            pango_layout_set_font_description(lay, fd);
            for (size_t i = 0; i < items.size(); ++i) {
                int iy = item_y[i];
                if (items[i].id == M_SEP) {
                    cairo_set_source_rgba(cr, dk ? 0.25 : 0.86, dk ? 0.29 : 0.89, dk ? 0.36 : 0.93, 0.85);
                    cairo_set_line_width(cr, 1.0 * sc);
                    cairo_move_to(cr, 10.0 * sc, iy + sep_h * 0.5);
                    cairo_line_to(cr, menu_w - 10.0 * sc, iy + sep_h * 0.5);
                    cairo_stroke(cr);
                    continue;
                }
                if (static_cast<int>(i) == hover_idx) {
                    double hx = 5.0 * sc, hy = iy + 1.0 * sc, hw = menu_w - 10.0 * sc, hh = item_h - 2.0 * sc, hr = 5.0 * sc;
                    cairo_new_sub_path(cr);
                    cairo_arc(cr, hx + hw - hr, hy + hr, hr, -M_PI * 0.5, 0.0);
                    cairo_arc(cr, hx + hw - hr, hy + hh - hr, hr, 0.0, M_PI * 0.5);
                    cairo_arc(cr, hx + hr, hy + hh - hr, hr, M_PI * 0.5, M_PI);
                    cairo_arc(cr, hx + hr, hy + hr, hr, M_PI, M_PI * 1.5);
                    cairo_close_path(cr);
                    cairo_set_source_rgba(cr, 0.22, 0.49, 0.96, dk ? 0.32 : 0.14);
                    cairo_fill(cr);
                }
                if (items[i].checked) {
                    cairo_set_source_rgb(cr, 0.18, 0.48, 0.96);
                    pango_layout_set_text(lay, "\xE2\x9C\x93", -1);
                    int cw = 0, ch = 0;
                    pango_layout_get_pixel_size(lay, &cw, &ch);
                    cairo_move_to(cr, 11.0 * sc, iy + (item_h - ch) * 0.5);
                    pango_cairo_show_layout(cr, lay);
                }
                if (items[i].id == M_QUIT) {
                    cairo_set_source_rgb(cr, dk ? 0.98 : 0.78, dk ? 0.46 : 0.18, dk ? 0.46 : 0.18);
                } else {
                    cairo_set_source_rgb(cr, dk ? 0.93 : 0.11, dk ? 0.95 : 0.15, dk ? 0.99 : 0.22);
                }
                pango_layout_set_text(lay, items[i].label.c_str(), -1);
                int tw = 0, th = 0;
                pango_layout_get_pixel_size(lay, &tw, &th);
                cairo_move_to(cr, 28.0 * sc, iy + (item_h - th) * 0.5);
                pango_cairo_show_layout(cr, lay);
            }
            g_object_unref(lay);
            cairo_destroy(cr);
            cairo_surface_flush(csurf);
            XFlush(dpy);
        };

        auto hit_item = [&](int lx, int ly) -> int {
            if (lx < 0 || lx >= menu_w || ly < 0 || ly >= menu_h) return -1;
            for (size_t i = 0; i < items.size(); ++i) {
                if (items[i].id == M_SEP) continue;
                if (ly >= item_y[i] && ly < item_y[i] + item_h) return static_cast<int>(i);
            }
            return -1;
        };

        XGrabPointer(dpy, menu_win, True, ButtonPressMask | ButtonReleaseMask | PointerMotionMask,
                     GrabModeAsync, GrabModeAsync, None, None, CurrentTime);
        int hover = -1;
        draw_menu(hover);

        MenuId chosen = M_NONE;
        bool open = true;
        int xfd = ConnectionNumber(dpy);
        while (open) {
            struct pollfd pfd{xfd, POLLIN, 0};
            if (poll(&pfd, 1, 200) <= 0) continue;
            while (XPending(dpy) > 0 && open) {
                XEvent ev{};
                XNextEvent(dpy, &ev);
                if (ev.type == Expose && ev.xexpose.window == menu_win) {
                    draw_menu(hover);
                } else if (ev.type == MotionNotify) {
                    int nh = hit_item(ev.xmotion.x_root - mx, ev.xmotion.y_root - my);
                    if (nh != hover) { hover = nh; draw_menu(hover); }
                } else if (ev.type == ButtonPress) {
                    int idx = hit_item(ev.xbutton.x_root - mx, ev.xbutton.y_root - my);
                    if (idx < 0) {
                        open = false;
                    } else if (ev.xbutton.button == Button1) {
                        chosen = items[idx].id;
                        open = false;
                    }
                } else if (ev.type == KeyPress) {
                    KeySym ks = XLookupKeysym(&ev.xkey, 0);
                    if (ks == XK_Escape) open = false;
                }
            }
        }

        XUngrabPointer(dpy, CurrentTime);
        pango_font_description_free(fd);
        cairo_surface_destroy(csurf);
        XDestroyWindow(dpy, menu_win);
        XFlush(dpy);

        switch (chosen) {
            case M_PET_PRISM:
                state.switch_to_pet(PetId::Prism, false);
                state.show_temp_bubble(pet_display_name(PetId::Prism, state.locale), 1.4f);
                std::printf("{\"event\":\"pet_changed\",\"pet\":\"prism\"}\n");
                std::fflush(stdout);
                break;
            case M_PET_GEMINI:
                state.switch_to_pet(PetId::Gemini, false);
                state.show_temp_bubble(pet_display_name(PetId::Gemini, state.locale), 1.4f);
                std::printf("{\"event\":\"pet_changed\",\"pet\":\"gemini\"}\n");
                std::fflush(stdout);
                break;
            case M_PET_FERRO:
                state.switch_to_pet(PetId::Ferro, false);
                state.show_temp_bubble(pet_display_name(PetId::Ferro, state.locale), 1.4f);
                std::printf("{\"event\":\"pet_changed\",\"pet\":\"ferro\"}\n");
                std::fflush(stdout);
                break;
            case M_PET_MOBIUS:
                state.switch_to_pet(PetId::Mobius, false);
                state.show_temp_bubble(pet_display_name(PetId::Mobius, state.locale), 1.4f);
                std::printf("{\"event\":\"pet_changed\",\"pet\":\"mobius\"}\n");
                std::fflush(stdout);
                break;
            case M_PET_GEMINICHAN:
                state.switch_to_pet(PetId::GeminiChan, false);
                state.show_temp_bubble(pet_display_name(PetId::GeminiChan, state.locale), 1.4f);
                std::printf("{\"event\":\"pet_changed\",\"pet\":\"gemini_chan\"}\n");
                std::fflush(stdout);
                break;
            case M_PET_NEKOCHAN:
                state.switch_to_pet(PetId::NekoChan, false);
                state.show_temp_bubble(pet_display_name(PetId::NekoChan, state.locale), 1.4f);
                std::printf("{\"event\":\"pet_changed\",\"pet\":\"neko_chan\"}\n");
                std::fflush(stdout);
                break;
            case M_PET_SHIBACHAN:
                state.switch_to_pet(PetId::ShibaChan, false);
                state.show_temp_bubble(pet_display_name(PetId::ShibaChan, state.locale), 1.4f);
                std::printf("{\"event\":\"pet_changed\",\"pet\":\"shiba_chan\"}\n");
                std::fflush(stdout);
                break;
            case M_PET_GHOSTCHAN:
                state.switch_to_pet(PetId::GhostChan, false);
                state.show_temp_bubble(pet_display_name(PetId::GhostChan, state.locale), 1.4f);
                std::printf("{\"event\":\"pet_changed\",\"pet\":\"ghost_chan\"}\n");
                std::fflush(stdout);
                break;
            case M_SZ_0: apply_size(0); break;
            case M_SZ_1: apply_size(1); break;
            case M_SZ_2: apply_size(2); break;
            case M_PWR_AUTO:
                state.power_manual = false;
                state.power_tier = detect_linux_power_tier();
                state.show_temp_bubble(power_mode_bubble(true, state.power_tier, state.locale), 1.8f);
                std::printf("{\"event\":\"power_changed\",\"tier\":\"%s\",\"mode\":\"auto\",\"manual\":false}\n",
                            state.power_tier == PowerTier::Ac ? "ac" : "battery");
                std::fflush(stdout);
                break;
            case M_PWR_3D:
                state.power_manual = true;
                state.power_tier = PowerTier::Ac;
                state.show_temp_bubble(power_mode_bubble(false, PowerTier::Ac, state.locale), 1.8f);
                std::printf("{\"event\":\"power_changed\",\"tier\":\"ac\",\"mode\":\"ac\",\"manual\":true}\n");
                std::fflush(stdout);
                break;
            case M_PWR_2D:
                state.power_manual = true;
                state.power_tier = PowerTier::Battery;
                state.show_temp_bubble(power_mode_bubble(false, PowerTier::Battery, state.locale), 1.8f);
                std::printf("{\"event\":\"power_changed\",\"tier\":\"battery\",\"mode\":\"battery\",\"manual\":true}\n");
                std::fflush(stdout);
                break;
            case M_FLIP_ANGLE:
                if (state.pet != PetId::Prism || state.power_tier == PowerTier::Battery) break;
                state.set_angle_preset(state.angle_preset == AnglePreset::Gemini ? AnglePreset::Paws : AnglePreset::Gemini);
                state.show_temp_bubble(angle_bubble(state.angle_preset, state.locale), 1.6f);
                break;
            case M_OPEN_HOST:
                std::printf("{\"event\":\"activate_host\",\"reason\":\"menu\"}\n");
                std::fflush(stdout);
                activate_antigravity_x11();
                break;
            case M_QUIT:
                std::printf("{\"event\":\"user_quit\"}\n");
                std::fflush(stdout);
                running = false;
                break;
            default:
                break;
        }
        last_frame = std::chrono::steady_clock::now();
    }

    bool handle_x_events() {
        bool interactive_redraw = false;
        while (XPending(dpy) > 0) {
            XEvent ev{};
            XNextEvent(dpy, &ev);
            switch (ev.type) {
                case ConfigureNotify: {
                    interactive_redraw = true;
                    int next_w = std::max(1, ev.xconfigure.width);
                    int next_h = std::max(1, ev.xconfigure.height);
                    bool resized = (next_w != win_w || next_h != win_h);
                    win_w = next_w;
                    win_h = next_h;
                    int rx = 0, ry = 0;
                    Window child = None;
                    if (XTranslateCoordinates(dpy, win, RootWindow(dpy, screen), 0, 0, &rx, &ry, &child)) {
                        if (has_last_win_pos && (rx != win_x || ry != win_y)) {
                            float dx = static_cast<float>(rx - win_x);
                            float dy = static_cast<float>(win_y - ry); // Y-up for 3D whip
                            if (std::hypot(dx, dy) > 0.5f) {
                                state.inject_drag_impulse(dx, dy);
                            }
                        }
                        if (rx != win_x || ry != win_y) {
                            win_x = rx;
                            win_y = ry;
                            pos_dirty = true;
                        }
                        has_last_win_pos = true;
                    }
                    if (resized) refresh_display_hz(true);
                    else refresh_display_hz(false);
                    break;
                }
                case EnterNotify:
                case LeaveNotify:
                    sample_cursor_gaze();
                    break;
                case ButtonPress:
                    interactive_redraw = true;
                    down_x = last_x = ev.xbutton.x;
                    down_y = last_y = ev.xbutton.y;
                    if (ev.xbutton.button == Button1) {
                        if (ev.xbutton.state & Mod1Mask) state.dragging_orbit = true;
                        else left_down = true;
                    } else if (ev.xbutton.button == Button3) {
                        right_down = true;
                        right_dragged = false;
                    }
                    break;
                case MotionNotify:
                    if (state.dragging_orbit) {
                        state.auto_orbit = false;
                        state.target_rot_y += static_cast<float>(ev.xmotion.x - last_x) * 0.014f;
                        state.target_rot_x += static_cast<float>(ev.xmotion.y - last_y) * 0.014f;
                        state.rot_y = state.target_rot_y;
                        state.rot_x = state.target_rot_x;
                        last_x = ev.xmotion.x; last_y = ev.xmotion.y;
                    } else if (left_down && std::hypot(ev.xmotion.x - down_x, ev.xmotion.y - down_y) > 4.0 * ui_scale) {
                        left_down = false;
                        start_wm_move(ev.xmotion.x_root, ev.xmotion.y_root);
                    } else if (right_down && !right_dragged && std::hypot(ev.xmotion.x - down_x, ev.xmotion.y - down_y) > 4.0 * ui_scale) {
                        right_dragged = true;
                        state.dragging_orbit = true;
                        last_x = ev.xmotion.x; last_y = ev.xmotion.y;
                    } else {
                        sample_cursor_gaze();
                    }
                    break;
                case ButtonRelease:
                    interactive_redraw = true;
                    if (ev.xbutton.button == Button1) {
                        if (state.dragging_orbit) {
                            state.dragging_orbit = false;
                        } else if (left_down) {
                            left_down = false;
                            float cx = static_cast<float>(win_w) * 0.5f;
                            float cy = static_cast<float>(win_h) * 0.58f;
                            float r = std::max(1.0f, static_cast<float>(std::min(win_w, win_h)) * 0.36f);
                            float nx = clampf((static_cast<float>(ev.xbutton.x) - cx) / r, -1.0f, 1.0f);
                            float ny = clampf((cy - static_cast<float>(ev.xbutton.y)) / r, -1.0f, 1.0f);
                            auto now = std::chrono::steady_clock::now();
                            bool dbl = std::chrono::duration_cast<std::chrono::milliseconds>(now - last_click).count() < 320;
                            last_click = now;
                            if (dbl) {
                                std::printf("{\"event\":\"activate_host\",\"reason\":\"double_click\",\"state\":\"%s\"}\n", agent_state_str(state.state));
                                std::fflush(stdout);
                                activate_antigravity_x11();
                                state.trigger_pat(nx, ny, false);
                            } else if (is_persistent_bubble(state.state)) {
                                std::printf("{\"event\":\"activate_host\",\"reason\":\"%s\",\"state\":\"%s\"}\n",
                                            agent_state_str(state.state), agent_state_str(state.state));
                                std::fflush(stdout);
                                activate_antigravity_x11();
                                state.trigger_pat(nx, ny, false);
                            } else {
                                std::printf("{\"event\":\"pat\",\"pet\":\"%s\",\"state\":\"%s\"}\n", pet_id_str(state.pet), agent_state_str(state.state));
                                std::fflush(stdout);
                                state.trigger_pat(nx, ny, true);
                            }
                        }
                    } else if (ev.xbutton.button == Button3) {
                        bool show_menu = (right_down && !right_dragged);
                        right_down = false;
                        right_dragged = false;
                        state.dragging_orbit = false;
                        if (show_menu) {
                            show_context_menu(ev.xbutton.x_root, ev.xbutton.y_root);
                        }
                    }
                    break;
                case KeyPress: {
                    interactive_redraw = true;
                    KeySym ks = XLookupKeysym(&ev.xkey, 0);
                    if (ks == XK_Tab) {
                        PetId np = next_pet(state.pet, state.dev_mode);
                        state.switch_to_pet(np, false);
                        state.show_temp_bubble(pet_display_name(np, state.locale), 1.4f);
                        std::printf("{\"event\":\"pet_changed\",\"pet\":\"%s\"}\n", pet_id_str(np));
                        std::fflush(stdout);
                    } else if (ks == XK_1) {
                        state.switch_to_pet(PetId::Prism, false);
                        state.show_temp_bubble(pet_display_name(PetId::Prism, state.locale), 1.4f);
                        std::printf("{\"event\":\"pet_changed\",\"pet\":\"prism\"}\n");
                        std::fflush(stdout);
                    } else if (ks == XK_2) {
                        state.switch_to_pet(PetId::Gemini, false);
                        state.show_temp_bubble(pet_display_name(PetId::Gemini, state.locale), 1.4f);
                        std::printf("{\"event\":\"pet_changed\",\"pet\":\"gemini\"}\n");
                        std::fflush(stdout);
                    } else if (ks == XK_3) {
                        state.switch_to_pet(PetId::Ferro, false);
                        state.show_temp_bubble(pet_display_name(PetId::Ferro, state.locale), 1.4f);
                        std::printf("{\"event\":\"pet_changed\",\"pet\":\"ferro\"}\n");
                        std::fflush(stdout);
                    } else if (ks == XK_4) {
                        state.switch_to_pet(PetId::Mobius, false);
                        state.show_temp_bubble(pet_display_name(PetId::Mobius, state.locale), 1.4f);
                        std::printf("{\"event\":\"pet_changed\",\"pet\":\"mobius\"}\n");
                        std::fflush(stdout);
                    } else if (ks == XK_5 && state.dev_mode) {
                        state.switch_to_pet(PetId::GeminiChan, false);
                        state.show_temp_bubble(pet_display_name(PetId::GeminiChan, state.locale), 1.4f);
                        std::printf("{\"event\":\"pet_changed\",\"pet\":\"gemini_chan\"}\n");
                        std::fflush(stdout);
                    } else if (ks == XK_6 && state.dev_mode) {
                        state.switch_to_pet(PetId::NekoChan, false);
                        state.show_temp_bubble(pet_display_name(PetId::NekoChan, state.locale), 1.4f);
                        std::printf("{\"event\":\"pet_changed\",\"pet\":\"neko_chan\"}\n");
                        std::fflush(stdout);
                    } else if (ks == XK_7 && state.dev_mode) {
                        state.switch_to_pet(PetId::ShibaChan, false);
                        state.show_temp_bubble(pet_display_name(PetId::ShibaChan, state.locale), 1.4f);
                        std::printf("{\"event\":\"pet_changed\",\"pet\":\"shiba_chan\"}\n");
                        std::fflush(stdout);
                    } else if (ks == XK_8 && state.dev_mode) {
                        state.switch_to_pet(PetId::GhostChan, false);
                        state.show_temp_bubble(pet_display_name(PetId::GhostChan, state.locale), 1.4f);
                        std::printf("{\"event\":\"pet_changed\",\"pet\":\"ghost_chan\"}\n");
                        std::fflush(stdout);
                    } else if (ks == XK_g || ks == XK_G) {
                        if (state.pet == PetId::Prism && state.power_tier != PowerTier::Battery) {
                            state.set_angle_preset(state.angle_preset == AnglePreset::Gemini ? AnglePreset::Paws : AnglePreset::Gemini);
                            state.show_temp_bubble(angle_bubble(state.angle_preset, state.locale), 1.6f);
                        }
                    } else if (ks == XK_p || ks == XK_P) {
                        state.power_manual = true;
                        state.power_tier = (state.power_tier == PowerTier::Ac) ? PowerTier::Battery : PowerTier::Ac;
                        state.show_temp_bubble(power_mode_bubble(false, state.power_tier, state.locale), 1.8f);
                        std::printf("{\"event\":\"power_changed\",\"tier\":\"%s\",\"mode\":\"%s\",\"manual\":true}\n",
                                    state.power_tier == PowerTier::Ac ? "ac" : "battery",
                                    state.power_tier == PowerTier::Ac ? "ac" : "battery");
                        std::fflush(stdout);
                    } else if (ks == XK_bracketleft) apply_size(state.size_idx - 1);
                    else if (ks == XK_bracketright) apply_size(state.size_idx + 1);
                    break;
                }
            }
        }
        return interactive_redraw;
    }

    void run() {
        const bool stdin_is_pipe = (isatty(STDIN_FILENO) == 0);
        fcntl(STDIN_FILENO, F_SETFL, fcntl(STDIN_FILENO, F_GETFL, 0) | O_NONBLOCK);
        int xfd = ConnectionNumber(dpy);
        std::string stdin_buf;

#if defined(__aarch64__)
        const char* arch = "arm64";
#else
        const char* arch = "x64";
#endif
        std::printf("{\"event\":\"ready\",\"platform\":\"linux\",\"arch\":\"%s\",\"engine\":\"x11-egl-gles3\",\"power_tier\":\"%s\"}\n",
                    arch, state.power_tier == PowerTier::Ac ? "ac" : "battery");
        std::fflush(stdout);
        state.show_temp_bubble(power_hint_bubble(state.power_tier, state.locale), 2.0f);

        bool slept = false;
        bool force_redraw = true;
        auto next_frame_deadline = std::chrono::steady_clock::now();
        while (running && !g_signal_quit) {
            if (XPending(dpy) > 0 && handle_x_events()) {
                force_redraw = true;
            }

            // Check /sys/class/power_supply lazily every 15s (zero subprocess forks)
            auto now = std::chrono::steady_clock::now();
            if (!state.power_manual && std::chrono::duration_cast<std::chrono::seconds>(now - last_power_poll).count() >= 15) {
                last_power_poll = now;
                PowerTier next = detect_linux_power_tier();
                if (next != state.power_tier) {
                    state.power_tier = next;
                    state.show_temp_bubble(power_hint_bubble(next, state.locale), 1.8f);
                    std::printf("{\"event\":\"power_changed\",\"tier\":\"%s\"}\n", next == PowerTier::Ac ? "ac" : "battery");
                    std::fflush(stdout);
                    if (slept) {
                        slept = false;
                        last_frame = now;
                    }
                    next_frame_deadline = now;
                    force_redraw = true;
                }
            }

            // Check fullscreen avoidance every ~1s via EWMH _NET_WM_STATE_FULLSCREEN
            if (std::chrono::duration_cast<std::chrono::milliseconds>(now - last_fs_poll).count() >= 1000) {
                last_fs_poll = now;
                if (pos_dirty && !hidden_for_fullscreen) save_window_state();
                bool fs = detect_x11_fullscreen();
                if (fs != hidden_for_fullscreen) {
                    hidden_for_fullscreen = fs;
                    if (fs) {
                        XUnmapWindow(dpy, win);
                        XFlush(dpy);
                    } else {
                        set_window_atoms();
                        XMapWindow(dpy, win);
                        XMoveWindow(dpy, win, win_x, win_y);
                        request_ewmh_state_above();
                        XFlush(dpy);
                        slept = false;
                        last_frame = now;
                        next_frame_deadline = now;
                        force_redraw = true;
                    }
                }
            }

            bool want_sleep = hidden_for_fullscreen || state.can_zero_draw_sleep();
            int target_fps = std::max(8, state.target_fps());
            auto frame_period = std::chrono::microseconds(1000000 / target_fps);

            if (!hidden_for_fullscreen && (!want_sleep || !slept)) {
                if (force_redraw || now >= next_frame_deadline || (want_sleep && !slept)) {
                    auto render_start = now;
                    render_frame();
                    force_redraw = false;
                    slept = want_sleep;
                    auto after_render = std::chrono::steady_clock::now();
                    // Advance absolute frame deadline from render_start so vsync blocking in eglSwapBuffers
                    // is counted toward the frame period (prevents halving 60Hz down to 30fps!).
                    auto ideal_next = render_start + frame_period;
                    next_frame_deadline = (ideal_next > after_render) ? ideal_next : after_render;
                    now = after_render;
                }
            }

            // Single-syscall poll() on X11 + stdin:
            // - Never reset last_frame on active-loop POLLIN (XWayland DRI3 Present events would starve dt!)
            // - Only reset last_frame when waking from zero-draw sleep, and pace poll timeout to next_frame_deadline.
            int timeout_ms;
            if (XPending(dpy) > 0) {
                timeout_ms = 0;
            } else if (hidden_for_fullscreen) {
                timeout_ms = 1000;
            } else if (want_sleep && slept) {
                timeout_ms = 1500;
            } else {
                auto rem_us = std::chrono::duration_cast<std::chrono::microseconds>(next_frame_deadline - now).count();
                timeout_ms = rem_us <= 0 ? 0 : static_cast<int>((rem_us + 999) / 1000);
            }
            struct pollfd pfds[2] = {{xfd, POLLIN, 0}, {STDIN_FILENO, POLLIN, 0}};
            int pr = poll(pfds, 2, timeout_ms);
            if (pr > 0) {
                if (pfds[0].revents & POLLIN) {
                    if (slept) {
                        slept = false;
                        last_frame = std::chrono::steady_clock::now();
                        next_frame_deadline = last_frame;
                        force_redraw = true;
                    }
                }
                if (pfds[1].revents & (POLLIN | POLLHUP | POLLERR)) {
                    if (pfds[1].revents & POLLIN) {
                        char chunk[1024];
                        ssize_t n = read(STDIN_FILENO, chunk, sizeof(chunk));
                        if (n > 0) {
                            stdin_buf.append(chunk, static_cast<size_t>(n));
                            size_t nl;
                            while ((nl = stdin_buf.find('\n')) != std::string::npos) {
                                std::string line = stdin_buf.substr(0, nl);
                                stdin_buf.erase(0, nl + 1);
                                if (!apply_ipc_line(state, line, detect_linux_power_tier)) running = false;
                                if (slept) {
                                    slept = false;
                                    last_frame = std::chrono::steady_clock::now();
                                }
                                next_frame_deadline = std::chrono::steady_clock::now();
                                force_redraw = true;
                            }
                        } else if (n == 0 && stdin_is_pipe) {
                            // Host pipe closed (daemon exited or crashed)
                            running = false;
                        }
                    } else if (stdin_is_pipe) {
                        // POLLHUP / POLLERR with no pending data -> exit cleanly instead of busy-looping
                        running = false;
                    }
                }
            }
        }
        save_window_state();
        cleanup();
    }
};

int main(int argc, char** argv) {
    std::signal(SIGTERM, handle_term_signal);
    std::signal(SIGINT, handle_term_signal);
    // Force X11 EGL platform early before any Mesa/EGL loader touches EGL_PLATFORM=wayland
    setenv("EGL_PLATFORM", "x11", 1);
    LinuxPetApp app;
    if (const char* cs_env = std::getenv("AGPET_CUSTOM_SPRITES_DIR"); cs_env && cs_env[0]) {
        app.custom_sprites_dir = cs_env;
    }
    app.state.locale = detect_linux_locale();
    app.state.dark = detect_linux_dark_mode();
    app.state.power_tier = detect_linux_power_tier();
    for (int i = 1; i < argc; ++i) {
        std::string flag(argv[i]);
        if (flag == "--dev-mode") {
            app.state.dev_mode = true;
            continue;
        }
        if (i + 1 >= argc) break;
        std::string val(argv[i + 1]);
        if (flag == "--pet") {
            if (auto pid = parse_pet_id(val)) app.state.switch_to_pet(*pid, true);
            ++i;
        } else if (flag == "--state") {
            if (auto st_id = parse_agent_state(val)) app.state.set_state(*st_id);
            ++i;
        } else if (flag == "--subagents") {
            app.state.subagents = std::clamp(std::atoi(val.c_str()), 0, 10);
            ++i;
        } else if (flag == "--power") {
            if (val == "ac") { app.state.power_manual = true; app.state.power_tier = PowerTier::Ac; }
            else if (val == "battery") { app.state.power_manual = true; app.state.power_tier = PowerTier::Battery; }
            else if (val == "auto") { app.state.power_manual = false; app.state.power_tier = detect_linux_power_tier(); }
            ++i;
        } else if (flag == "--locale") {
            app.state.locale = parse_locale(val);
            ++i;
        } else if (flag == "--custom-sprites-dir") {
            app.custom_sprites_dir = val;
            ++i;
        }
    }
    if (!app.state.dev_mode && is_dev_pet(app.state.pet)) {
        app.state.switch_to_pet(PetId::Prism, true);
    }
    app.state.sync_pixel_morph_immediate();
    if (!app.init()) {
        app.cleanup();
        return 1;
    }
    app.run();
    return 0;
}
