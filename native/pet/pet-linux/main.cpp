// Antigravity Native 3D Desktop Pet — Linux Pure Native (X11 ARGB + EGL + GLES3 + Cairo/Pango)
// Targets: linux-x64 & linux-arm64. Uses single-syscall poll() for 0.0% CPU idle sleep!

#include <X11/Xatom.h>
#include <X11/Xlib.h>
#include <X11/Xutil.h>
#include <X11/extensions/Xrandr.h>
#include <X11/extensions/shape.h>
#include <X11/keysym.h>

#include <EGL/egl.h>
#include <GLES3/gl3.h>

#include <cairo/cairo.h>
#include <pango/pangocairo.h>

#include <fcntl.h>
#include <poll.h>
#include <unistd.h>

#include "../pet-common/geometry.hpp"
#include "../pet-common/state.hpp"
#include "shaders_gles.hpp"

#include <chrono>
#include <cmath>
#include <cstdio>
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
    if (!vs || !fs) return 0;
    GLuint p = glCreateProgram();
    glAttachShader(p, vs);
    glAttachShader(p, fs);
    glLinkProgram(p);
    glDeleteShader(vs);
    glDeleteShader(fs);
    return p;
}

struct LinuxPetApp {
    Display* dpy = nullptr;
    Window win = 0;
    int screen = 0;
    EGLDisplay egl_dpy = EGL_NO_DISPLAY;
    EGLContext egl_ctx = EGL_NO_CONTEXT;
    EGLSurface egl_surf = EGL_NO_SURFACE;

    PetAppState state;
    int win_w = 118, win_h = 134;
    bool running = true;

    GLuint prog_prism = 0, prog_ferro = 0, prog_mobius = 0;
    GLuint prog_amb = 0, prog_orb = 0, prog_bub = 0, prog_pix = 0;
    GLuint dummy_vao = 0, orb_vao = 0, orb_vbo = 0;
    GLuint bub_tex = 0;
    int bub_w = 0, bub_h = 0;
    std::optional<BubbleSpec> cached_bubble;
    std::map<std::string, GpuMesh> meshes;
    std::vector<OrbiterInstance> back_insts, front_insts;

    bool left_down = false, right_down = false;
    int down_x = 0, down_y = 0, last_x = 0, last_y = 0;
    std::chrono::steady_clock::time_point last_click = std::chrono::steady_clock::now() - std::chrono::seconds(5);
    std::chrono::steady_clock::time_point last_frame = std::chrono::steady_clock::now();
    std::chrono::steady_clock::time_point last_power_poll = std::chrono::steady_clock::now();

    void set_window_atoms() {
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

    void refresh_display_hz() {
        XRRScreenConfiguration* cfg = XRRGetScreenInfo(dpy, RootWindow(dpy, screen));
        if (cfg) {
            short rate = XRRConfigCurrentRate(cfg);
            if (rate >= 48 && rate <= 360) state.display_hz = rate;
            XRRFreeScreenConfigInfo(cfg);
        }
    }

    bool init() {
        dpy = XOpenDisplay(nullptr);
        if (!dpy) {
            std::printf("{\"event\":\"fallback_recommended\",\"reason\":\"no_x11_display\"}\n");
            std::fflush(stdout);
            return false;
        }
        screen = DefaultScreen(dpy);
        XVisualInfo vinfo{};
        if (!XMatchVisualInfo(dpy, screen, 32, TrueColor, &vinfo)) {
            std::printf("{\"event\":\"fallback_recommended\",\"reason\":\"no_argb_visual\"}\n");
            std::fflush(stdout);
            return false;
        }

        XSetWindowAttributes swa{};
        swa.colormap = XCreateColormap(dpy, RootWindow(dpy, screen), vinfo.visual, AllocNone);
        swa.background_pixel = 0;
        swa.border_pixel = 0;
        swa.event_mask = ExposureMask | ButtonPressMask | ButtonReleaseMask | PointerMotionMask | KeyPressMask | StructureNotifyMask;

        int sw = DisplayWidth(dpy, screen), sh = DisplayHeight(dpy, screen);
        win_w = SIZE_PRESETS[1].w; win_h = SIZE_PRESETS[1].h;
        win = XCreateWindow(
            dpy, RootWindow(dpy, screen), sw - win_w - 24, sh - win_h - 48, win_w, win_h, 0,
            vinfo.depth, InputOutput, vinfo.visual,
            CWColormap | CWBackPixel | CWBorderPixel | CWEventMask, &swa);
        XStoreName(dpy, win, "Antigravity Pet");
        set_window_atoms();
        XMapWindow(dpy, win);

        egl_dpy = eglGetDisplay(reinterpret_cast<EGLNativeDisplayType>(dpy));
        if (!eglInitialize(egl_dpy, nullptr, nullptr)) return false;
        eglBindAPI(EGL_OPENGL_ES_API);

        const EGLint cfg_attrs[] = {
            EGL_SURFACE_TYPE, EGL_WINDOW_BIT,
            EGL_RENDERABLE_TYPE, EGL_OPENGL_ES3_BIT,
            EGL_RED_SIZE, 8, EGL_GREEN_SIZE, 8, EGL_BLUE_SIZE, 8, EGL_ALPHA_SIZE, 8,
            EGL_DEPTH_SIZE, 24, EGL_SAMPLE_BUFFERS, 1, EGL_SAMPLES, 4,
            EGL_NONE
        };
        EGLConfig cfg{}; EGLint ncfg = 0;
        if (!eglChooseConfig(egl_dpy, cfg_attrs, &cfg, 1, &ncfg) || ncfg < 1) {
            // Fallback without 4x MSAA if driver lacks MSAA on ARGB visual
            const EGLint fb_attrs[] = {
                EGL_SURFACE_TYPE, EGL_WINDOW_BIT, EGL_RENDERABLE_TYPE, EGL_OPENGL_ES3_BIT,
                EGL_RED_SIZE, 8, EGL_GREEN_SIZE, 8, EGL_BLUE_SIZE, 8, EGL_ALPHA_SIZE, 8,
                EGL_DEPTH_SIZE, 24, EGL_NONE
            };
            if (!eglChooseConfig(egl_dpy, fb_attrs, &cfg, 1, &ncfg) || ncfg < 1) return false;
        }

        const EGLint ctx_attrs[] = {EGL_CONTEXT_CLIENT_VERSION, 3, EGL_NONE};
        egl_ctx = eglCreateContext(egl_dpy, cfg, EGL_NO_CONTEXT, ctx_attrs);
        egl_surf = eglCreateWindowSurface(egl_dpy, cfg, static_cast<EGLNativeWindowType>(win), nullptr);
        if (egl_ctx == EGL_NO_CONTEXT || egl_surf == EGL_NO_SURFACE) return false;
        eglMakeCurrent(egl_dpy, egl_surf, egl_surf, egl_ctx);
        eglSwapInterval(egl_dpy, 1);

        prog_prism = link_program(GLES_VS_PRISM, GLES_FS_PRISM);
        prog_ferro = link_program(GLES_VS_FERRO, GLES_FS_FERRO);
        prog_mobius = link_program(GLES_VS_MOBIUS, GLES_FS_MOBIUS);
        prog_amb = link_program(GLES_VS_FULLSCREEN, GLES_FS_AMBIENT);
        prog_orb = link_program(GLES_VS_ORBITER, GLES_FS_ORBITER);
        prog_bub = link_program(GLES_VS_BUBBLE, GLES_FS_BUBBLE);
        prog_pix = link_program(GLES_VS_FULLSCREEN, GLES_FS_PIXEL2D);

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

        refresh_display_hz();
        state.power_tier = detect_linux_on_battery() ? PowerTier::Battery : PowerTier::Ac;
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
        else md = hi ? build_mobius_mesh(168, 24, 24, 36) : build_mobius_mesh(108, 16, 18, 28);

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
        cairo_surface_t* tmp = cairo_image_surface_create(CAIRO_FORMAT_ARGB32, 1, 1);
        cairo_t* tc = cairo_create(tmp);
        PangoLayout* lay = pango_cairo_create_layout(tc);
        PangoFontDescription* fd = pango_font_description_from_string("Sans SemiBold 9");
        pango_layout_set_font_description(lay, fd);
        pango_layout_set_text(lay, spec->text.c_str(), -1);
        int tw = 0, th = 0;
        pango_layout_get_pixel_size(lay, &tw, &th);
        g_object_unref(lay); cairo_destroy(tc); cairo_surface_destroy(tmp);

        int pad_x = 9, pad_y = 4, margin = 3;
        bub_w = std::min(win_w, std::max(28, tw + (pad_x + margin) * 2));
        bub_h = std::max(18, th + (pad_y + margin) * 2);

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

        if (spec->tone == BubbleTone::Attention) cairo_set_source_rgba(cr, 0.90, 0.54, 0.03, 0.92);
        else if (spec->tone == BubbleTone::Celebrate) cairo_set_source_rgba(cr, spec->dark ? 0.20 : 0.05, spec->dark ? 0.83 : 0.65, spec->dark ? 0.60 : 0.42, 0.92);
        else if (spec->tone == BubbleTone::Error) cairo_set_source_rgba(cr, 0.90, 0.24, 0.24, 0.92);
        else cairo_set_source_rgba(cr, spec->dark ? 0.27 : 0.82, spec->dark ? 0.32 : 0.86, spec->dark ? 0.42 : 0.92, 0.95);
        cairo_set_line_width(cr, spec->tone == BubbleTone::Normal ? 1.0 : 1.4);
        cairo_stroke(cr);

        PangoLayout* dl = pango_cairo_create_layout(cr);
        pango_layout_set_font_description(dl, fd);
        pango_layout_set_text(dl, spec->text.c_str(), -1);
        if (spec->tone == BubbleTone::Attention) cairo_set_source_rgb(cr, spec->dark ? 0.99 : 0.57, spec->dark ? 0.88 : 0.25, spec->dark ? 0.28 : 0.05);
        else if (spec->tone == BubbleTone::Celebrate) cairo_set_source_rgb(cr, spec->dark ? 0.65 : 0.03, spec->dark ? 0.95 : 0.40, spec->dark ? 0.82 : 0.26);
        else if (spec->tone == BubbleTone::Error) cairo_set_source_rgb(cr, spec->dark ? 1.0 : 0.60, spec->dark ? 0.79 : 0.11, spec->dark ? 0.79 : 0.11);
        else cairo_set_source_rgb(cr, spec->dark ? 0.93 : 0.09, spec->dark ? 0.95 : 0.13, spec->dark ? 0.99 : 0.20);
        cairo_move_to(cr, (bub_w - tw) * 0.5, (bub_h - th) * 0.5);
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

    void render_frame() {
        auto now = std::chrono::steady_clock::now();
        float dt = std::min(0.05f, std::chrono::duration<float>(now - last_frame).count());
        last_frame = now;
        state.step(dt);

        float aspect = std::max(0.2f, static_cast<float>(win_w) / static_cast<float>(win_h));
        AmbientUniforms amb_u{};
        PetUniforms pet_u{};
        PixelUniforms pix_u{};
        state.build_frame_uniforms(aspect, PET_CENTER_NDC_Y, false, amb_u, pet_u, &pix_u);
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
        glUniform4fv(glGetUniformLocation(prog_amb, "uA0"), 1, amb_u.a0);
        glUniform4fv(glGetUniformLocation(prog_amb, "uA1"), 1, amb_u.a1);
        glUniform4fv(glGetUniformLocation(prog_amb, "uA2"), 1, amb_u.a2);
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

        // Pass 3a: Active 3D Pet (SKIPPED in steady Battery 2D Pixel mode for ultra-low power!)
        if (morph < 0.999f) {
            const auto& mesh = get_mesh(state.pet, state.power_tier == PowerTier::Ac || morph < 0.999f);
            GLuint prog = (state.pet == PetId::Prism) ? prog_prism : (state.pet == PetId::Ferro) ? prog_ferro : prog_mobius;
            glEnable(GL_DEPTH_TEST);
            if (state.pet == PetId::Ferro) glEnable(GL_CULL_FACE); else glDisable(GL_CULL_FACE);
            glUseProgram(prog);
            glUniformMatrix4fv(glGetUniformLocation(prog, "uProj"), 1, GL_FALSE, pet_u.proj);
            glUniformMatrix4fv(glGetUniformLocation(prog, "uModel"), 1, GL_FALSE, pet_u.model);
            glUniform4fv(glGetUniformLocation(prog, "uNormC0"), 1, pet_u.norm_c0);
            glUniform4fv(glGetUniformLocation(prog, "uNormC1"), 1, pet_u.norm_c1);
            glUniform4fv(glGetUniformLocation(prog, "uNormC2"), 1, pet_u.norm_c2);
            glUniform4fv(glGetUniformLocation(prog, "uP0"), 1, pet_u.p0);
            glUniform4fv(glGetUniformLocation(prog, "uP1"), 1, pet_u.p1);
            glUniform4fv(glGetUniformLocation(prog, "uP2"), 1, pet_u.p2);
            glUniform4fv(glGetUniformLocation(prog, "uP3"), 1, pet_u.p3);
            glBindVertexArray(mesh.vao);
            glDrawElements(GL_TRIANGLES, mesh.index_count, GL_UNSIGNED_INT, nullptr);
        }

        // Pass 3b: Ultra-low-power 2D Pixel Art Sprite (+ Scanline during 3D <-> 2D morph)
        if (morph > 0.001f) {
            glDisable(GL_DEPTH_TEST);
            glDisable(GL_CULL_FACE);
            glUseProgram(prog_pix);
            glUniform4fv(glGetUniformLocation(prog_pix, "uQ0"), 1, pix_u.q0);
            glUniform4fv(glGetUniformLocation(prog_pix, "uQ1"), 1, pix_u.q1);
            glUniform4fv(glGetUniformLocation(prog_pix, "uQ2"), 1, pix_u.q2);
            glBindVertexArray(dummy_vao);
            glDrawArrays(GL_TRIANGLES, 0, 6);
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
            glUniform4fv(glGetUniformLocation(prog_bub, "uRect"), 1, rect);
            glActiveTexture(GL_TEXTURE0);
            glBindTexture(GL_TEXTURE_2D, bub_tex);
            glUniform1i(glGetUniformLocation(prog_bub, "uTex"), 0);
            glBindVertexArray(dummy_vao);
            glDrawArrays(GL_TRIANGLES, 0, 6);
        }

        eglSwapBuffers(egl_dpy, egl_surf);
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
        win_w = SIZE_PRESETS[state.size_idx].w;
        win_h = SIZE_PRESETS[state.size_idx].h;
        XResizeWindow(dpy, win, win_w, win_h);
        state.show_temp_bubble(SIZE_PRESETS[state.size_idx].label, 1.3f);
        update_input_shape();
    }

    void handle_x_events() {
        while (XPending(dpy) > 0) {
            XEvent ev{};
            XNextEvent(dpy, &ev);
            switch (ev.type) {
                case ConfigureNotify:
                    win_w = std::max(1, ev.xconfigure.width);
                    win_h = std::max(1, ev.xconfigure.height);
                    refresh_display_hz();
                    break;
                case ButtonPress:
                    down_x = last_x = ev.xbutton.x;
                    down_y = last_y = ev.xbutton.y;
                    if (ev.xbutton.button == Button1) {
                        if (ev.xbutton.state & Mod1Mask) state.dragging_orbit = true;
                        else left_down = true;
                    } else if (ev.xbutton.button == Button3) {
                        right_down = true;
                        state.dragging_orbit = true;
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
                    } else if (left_down && std::hypot(ev.xmotion.x - down_x, ev.xmotion.y - down_y) > 4.0) {
                        left_down = false;
                        start_wm_move(ev.xmotion.x_root, ev.xmotion.y_root);
                    }
                    break;
                case ButtonRelease:
                    if (ev.xbutton.button == Button1) {
                        if (state.dragging_orbit) {
                            state.dragging_orbit = false;
                        } else if (left_down) {
                            left_down = false;
                            auto now = std::chrono::steady_clock::now();
                            bool dbl = std::chrono::duration_cast<std::chrono::milliseconds>(now - last_click).count() < 320;
                            last_click = now;
                            if (dbl && state.pet == PetId::Prism) {
                                AnglePreset next = (state.angle_preset == AnglePreset::Gemini) ? AnglePreset::Paws : AnglePreset::Gemini;
                                state.set_angle_preset(next);
                                state.show_temp_bubble(next == AnglePreset::Gemini ? "Gemini 四角星" : "侧视角", 1.6f);
                            } else if (is_persistent_bubble(state.state)) {
                                std::printf("{\"event\":\"activate_host\",\"reason\":\"%s\"}\n", agent_state_str(state.state));
                                std::fflush(stdout);
                                state.trigger_pat();
                            } else {
                                std::printf("{\"event\":\"pat\",\"pet\":\"%s\",\"state\":\"%s\"}\n", pet_id_str(state.pet), agent_state_str(state.state));
                                std::fflush(stdout);
                                state.trigger_pat();
                            }
                        }
                    } else if (ev.xbutton.button == Button3) {
                        right_down = false;
                        state.dragging_orbit = false;
                    }
                    break;
                case KeyPress: {
                    KeySym ks = XLookupKeysym(&ev.xkey, 0);
                    if (ks == XK_Escape || ks == XK_q || ks == XK_Q) {
                        std::printf("{\"event\":\"user_quit\"}\n");
                        std::fflush(stdout);
                        running = false;
                    } else if (ks == XK_Tab) {
                        state.pet = next_pet(state.pet);
                        state.show_temp_bubble(pet_display_name(state.pet), 1.4f);
                        std::printf("{\"event\":\"pet_changed\",\"pet\":\"%s\"}\n", pet_id_str(state.pet));
                        std::fflush(stdout);
                    } else if (ks == XK_1) {
                        state.pet = PetId::Prism;
                        state.show_temp_bubble("星拱灵", 1.4f);
                        std::printf("{\"event\":\"pet_changed\",\"pet\":\"prism\"}\n");
                        std::fflush(stdout);
                    } else if (ks == XK_2) {
                        state.pet = PetId::Ferro;
                        state.show_temp_bubble("流光灵珠", 1.4f);
                        std::printf("{\"event\":\"pet_changed\",\"pet\":\"ferro\"}\n");
                        std::fflush(stdout);
                    } else if (ks == XK_3) {
                        state.pet = PetId::Mobius;
                        state.show_temp_bubble("莫比乌斯环", 1.4f);
                        std::printf("{\"event\":\"pet_changed\",\"pet\":\"mobius\"}\n");
                        std::fflush(stdout);
                    } else if (ks == XK_g || ks == XK_G) {
                        state.set_angle_preset(state.angle_preset == AnglePreset::Gemini ? AnglePreset::Paws : AnglePreset::Gemini);
                        state.show_temp_bubble(state.angle_preset == AnglePreset::Gemini ? "Gemini 四角星" : "侧视角", 1.6f);
                    } else if (ks == XK_p || ks == XK_P) {
                        state.power_manual = true;
                        state.power_tier = (state.power_tier == PowerTier::Ac) ? PowerTier::Battery : PowerTier::Ac;
                        state.show_temp_bubble(state.power_tier == PowerTier::Ac ? "外接·3D光影" : "离电·像素2D", 1.8f);
                        std::printf("{\"event\":\"power_changed\",\"tier\":\"%s\",\"manual\":true}\n", state.power_tier == PowerTier::Ac ? "ac" : "battery");
                        std::fflush(stdout);
                    } else if (ks == XK_bracketleft) apply_size(state.size_idx - 1);
                    else if (ks == XK_bracketright) apply_size(state.size_idx + 1);
                    break;
                }
            }
        }
    }

    void run() {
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
        state.show_temp_bubble(state.power_tier == PowerTier::Ac ? "外接·3D光影" : "离电·像素2D", 2.0f);

        bool slept = false;
        while (running) {
            handle_x_events();

            // Check /sys/class/power_supply lazily every 15s (zero subprocess forks)
            auto now = std::chrono::steady_clock::now();
            if (!state.power_manual && std::chrono::duration_cast<std::chrono::seconds>(now - last_power_poll).count() >= 15) {
                last_power_poll = now;
                PowerTier next = detect_linux_on_battery() ? PowerTier::Battery : PowerTier::Ac;
                if (next != state.power_tier) {
                    state.power_tier = next;
                    std::printf("{\"event\":\"power_changed\",\"tier\":\"%s\"}\n", next == PowerTier::Ac ? "ac" : "battery");
                    std::fflush(stdout);
                }
            }

            bool want_sleep = state.can_zero_draw_sleep();
            if (!want_sleep || !slept) {
                render_frame();
                slept = want_sleep;
            }

            // Single-syscall poll() on X11 + stdin: blocks indefinitely (0.0% CPU!) when sleeping!
            int timeout_ms = want_sleep ? 15000 : std::max(1, 1000 / std::max(12, state.target_fps()));
            struct pollfd pfds[2] = {{xfd, POLLIN, 0}, {STDIN_FILENO, POLLIN, 0}};
            int pr = poll(pfds, 2, timeout_ms);
            if (pr > 0) {
                if (pfds[0].revents & POLLIN) { slept = false; last_frame = std::chrono::steady_clock::now(); }
                if (pfds[1].revents & POLLIN) {
                    char chunk[1024];
                    ssize_t n = read(STDIN_FILENO, chunk, sizeof(chunk));
                    if (n > 0) {
                        stdin_buf.append(chunk, static_cast<size_t>(n));
                        size_t nl;
                        while ((nl = stdin_buf.find('\n')) != std::string::npos) {
                            std::string line = stdin_buf.substr(0, nl);
                            stdin_buf.erase(0, nl + 1);
                            if (!apply_ipc_line(state, line)) running = false;
                            slept = false;
                            last_frame = std::chrono::steady_clock::now();
                        }
                    }
                }
            }
        }
    }
};

int main() {
    LinuxPetApp app;
    if (!app.init()) return 1;
    app.run();
    return 0;
}
