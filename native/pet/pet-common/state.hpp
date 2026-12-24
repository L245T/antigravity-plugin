#pragma once
#include "geometry.hpp"
#include <cstdio>
#include <cstdlib>
#include <cstring>
#include <optional>
#include <string>
#include <vector>

namespace agpet {

enum class PetId { Prism, Ferro, Mobius, Gemini, GeminiChan, NekoChan, ShibaChan, GhostChan };
inline bool is_sprite_pet(PetId p) {
    return p == PetId::GeminiChan || p == PetId::NekoChan || p == PetId::ShibaChan || p == PetId::GhostChan;
}
inline int sprite_pet_index(PetId p) {
    switch (p) {
        case PetId::GeminiChan: return 0;
        case PetId::NekoChan:   return 1;
        case PetId::ShibaChan:  return 2;
        case PetId::GhostChan:  return 3;
        default: return -1;
    }
}
enum class PetLocale { ZhHans, ZhHant, En };
enum class AgentState { Idle, Thinking, Streaming, Attention, Celebrate, Error, Sleep };
enum class PowerTier { Battery, Ac };
enum class AnglePreset { Paws, Gemini };
enum class BubbleTone { Normal, Attention, Celebrate, Error };
enum class OrbiterPhase { Inactive, Spawning, Orbiting, Returning };

inline PetLocale parse_locale(const std::string& raw) {
    size_t start = 0;
    size_t end = raw.size();
    while (start < end && (raw[start] == ' ' || raw[start] == '\t' || raw[start] == '\r' || raw[start] == '\n')) ++start;
    while (end > start && (raw[end - 1] == ' ' || raw[end - 1] == '\t' || raw[end - 1] == '\r' || raw[end - 1] == '\n')) --end;
    std::string low;
    low.reserve(end - start);
    for (size_t i = start; i < end; ++i) {
        unsigned char ch = static_cast<unsigned char>(raw[i]);
        if (ch >= 'A' && ch <= 'Z') low.push_back(static_cast<char>(ch - 'A' + 'a'));
        else if (ch == '_') low.push_back('-');
        else low.push_back(static_cast<char>(ch));
    }
    if (low == "zh-tw" || low == "zh-hk" || low == "zh-mo" || low == "zh-hant" || low.find("hant") != std::string::npos) {
        return PetLocale::ZhHant;
    }
    if (low == "zh" || low.rfind("zh-", 0) == 0) {
        return PetLocale::ZhHans;
    }
    return PetLocale::En;
}

inline std::optional<PetId> parse_pet_id(const std::string& raw) {
    if (raw == "prism") return PetId::Prism;
    if (raw == "ferro") return PetId::Ferro;
    if (raw == "mobius") return PetId::Mobius;
    if (raw == "gemini") return PetId::Gemini;
    if (raw == "gemini_chan") return PetId::GeminiChan;
    if (raw == "neko_chan") return PetId::NekoChan;
    if (raw == "shiba_chan") return PetId::ShibaChan;
    if (raw == "ghost_chan") return PetId::GhostChan;
    return std::nullopt;
}

inline std::optional<AgentState> parse_agent_state(const std::string& raw) {
    if (raw == "idle") return AgentState::Idle;
    if (raw == "thinking") return AgentState::Thinking;
    if (raw == "streaming") return AgentState::Streaming;
    if (raw == "attention") return AgentState::Attention;
    if (raw == "celebrate") return AgentState::Celebrate;
    if (raw == "error") return AgentState::Error;
    if (raw == "sleep") return AgentState::Sleep;
    return std::nullopt;
}

struct BubbleSpec {
    std::string text;
    BubbleTone tone = BubbleTone::Normal;
    bool dark = false;
    bool operator==(const BubbleSpec& o) const {
        return text == o.text && tone == o.tone && dark == o.dark;
    }
};

struct SizePreset { int w; int h; const char* label; };
constexpr std::array<SizePreset, 3> SIZE_PRESETS = {{
    {96,  112, "小尺寸"},
    {118, 134, "标准尺寸"},
    {144, 162, "大尺寸"},
}};

constexpr std::array<std::array<float, 3>, 10> SUBAGENT_COLORS = {{
    {0.192f, 0.525f, 1.000f},
    {0.000f, 0.725f, 0.361f},
    {0.984f, 0.737f, 0.016f},
    {0.988f, 0.255f, 0.239f},
    {0.455f, 0.655f, 1.000f},
    {0.176f, 0.831f, 0.749f},
    {1.000f, 0.620f, 0.173f},
    {1.000f, 0.369f, 0.494f},
    {0.204f, 0.827f, 0.600f},
    {0.376f, 0.647f, 0.980f},
}};

struct OrbiterSlot {
    OrbiterPhase phase = OrbiterPhase::Inactive;
    float t = 0.0f;                  // 0..1 progress for launch / deorbit
    float delay = 0.0f;              // subtle stagger delay when multiple launch/deorbit together
    bool split_kicked = false;       // whether launch recoil was applied to host body
    float angle = 0.0f;              // continuous clockwise phase integrator (rad)
    float base_speed = 1.32f;        // individual clockwise base angular velocity (rad/s)
    float speed_drift_freq = 0.55f;  // gentle per-orbiter breathing speed modulation frequency
    float speed_drift_phase = 0.0f;  // random phase so each star accelerates/coasts independently
    float orbit_r = 0.64f;           // randomized radius around comfortable base (~0.56..0.75)
    float tilt = 0.24f;              // pitch tilt (~9°..23° for layered 3D perspective)
    float roll = 0.16f;              // roll angle (±8°..±22° gentle crossing lanes)
    float size_scale = 1.0f;         // subtle organic variation per mini star
    float cur_r_scale = 0.0f;        // current normalized radius scale (0..1) for seamless transitions
    float ret_start_r_scale = 1.0f;  // radius scale captured when deorbit begins
    float last_vx = 0.0f;            // last projected velocity for impact bounce direction
    float last_vy = 0.0f;
};

struct PetSwitchVisuals {
    bool show_orb_only = false;
    float ball_amt = 0.0f;
    float pet_scale = 1.0f;
    float orb_scale = 0.0f;
};

struct FrameDrawPlan {
    PetId draw_pet = PetId::Prism;
    bool show_orb_only = false;
};

struct alignas(16) OrbiterInstance {
    float pos_size[4];  // (x, y, size, alpha)
    float vel_pad[4];   // (vx, vy, pet_center_y, aspect)
    float color_pad[4]; // (r, g, b, pixel_mode)
};
static_assert(sizeof(OrbiterInstance) == 48, "OrbiterInstance must be 48 bytes");

struct alignas(16) PetUniforms {
    float proj[16];
    float model[16];
    float norm_c0[4]; // (nx0, ny0, nz0, pixel_morph)
    float norm_c1[4]; // (nx1, ny1, nz1, ball_amt)
    float norm_c2[4]; // (nx2, ny2, nz2, ball_r or scale_ov)
    float p0[4];
    float p1[4];
    float p2[4];
    float p3[4];
    float p4[4];      // (wiggle_x, wiggle_y, whip_x, whip_y)
    float p5[4];      // (gaze_x, gaze_y, think_phase, think_amp)
};
static_assert(sizeof(PetUniforms) == 272, "PetUniforms must be 272 bytes (16-byte aligned)");

struct alignas(16) AmbientUniforms {
    float a0[4]; // (time, dark, hover_lift, pet_center_y)
    float a1[4]; // (attention_active, 0, 0, pat_age)
    float a2[4]; // (aspect, pixel_morph, 0, 0)
};
static_assert(sizeof(AmbientUniforms) == 48, "AmbientUniforms must be 48 bytes");

struct alignas(16) PixelUniforms {
    float q0[4]; // (time, pet_id [0=prism,1=ferro,2=mobius,3=gemini], dark, pet_center_y)
    float q1[4]; // (aspect, pixel_morph_eased, morph_dir, gemini_mode)
    float q2[4]; // (bob_y, state_id [0..6], pat_age, error_tint_mix)
    float q3[4]; // (gemini_cw_angle, gemini_flow_time, gemini_think_amp, sw_t)
};
static_assert(sizeof(PixelUniforms) == 64, "PixelUniforms must be 64 bytes");

struct alignas(16) SpriteUniforms {
    float s0[4]; // (time, aspect, pet_center_ndc_y, alpha_scale)
    float s1[4]; // (cell_col, cell_row, grid_cols, grid_rows)
    float s2[4]; // (scale_x, scale_y, tilt_rad, offset_y_ndc)
    float s3[4]; // (offset_x_ndc, flip_x, dark, glow_intensity)
    float s4[4]; // (tint_r, tint_g, tint_b, tint_mix)
};
static_assert(sizeof(SpriteUniforms) == 80, "SpriteUniforms must be 80 bytes");

inline const char* pet_id_str(PetId p) {
    switch (p) {
        case PetId::Prism:      return "prism";
        case PetId::Ferro:      return "ferro";
        case PetId::Mobius:     return "mobius";
        case PetId::Gemini:     return "gemini";
        case PetId::GeminiChan: return "gemini_chan";
        case PetId::NekoChan:   return "neko_chan";
        case PetId::ShibaChan:  return "shiba_chan";
        case PetId::GhostChan:  return "ghost_chan";
    }
    return "prism";
}

inline const char* pet_display_name(PetId p, PetLocale loc = PetLocale::ZhHans) {
    if (loc == PetLocale::En) {
        switch (p) {
            case PetId::Prism:      return "Prism";
            case PetId::Ferro:      return "Ferro";
            case PetId::Mobius:     return "Mobius";
            case PetId::Gemini:     return "Gemini Spark";
            case PetId::GeminiChan: return "Gemini-chan";
            case PetId::NekoChan:   return "Mochi Neko";
            case PetId::ShibaChan:  return "Shiba Mochi";
            case PetId::GhostChan:  return "Boo Spirit";
        }
        return "Prism";
    }
    if (loc == PetLocale::ZhHant) {
        switch (p) {
            case PetId::Prism:      return "反重力拱";
            case PetId::Ferro:      return "流光靈珠";
            case PetId::Mobius:     return "莫比烏斯環";
            case PetId::Gemini:     return "雙子星芒";
            case PetId::GeminiChan: return "Gemini娘";
            case PetId::NekoChan:   return "星糖貓娘";
            case PetId::ShibaChan:  return "柴犬糰子";
            case PetId::GhostChan:  return "晴天幽靈";
        }
        return "反重力拱";
    }
    switch (p) {
        case PetId::Prism:      return "反重力拱";
        case PetId::Ferro:      return "流光灵珠";
        case PetId::Mobius:     return "莫比乌斯环";
        case PetId::Gemini:     return "双子星芒";
        case PetId::GeminiChan: return "Gemini娘";
        case PetId::NekoChan:   return "星糖猫娘";
        case PetId::ShibaChan:  return "柴犬团子";
        case PetId::GhostChan:  return "晴天幽灵";
    }
    return "反重力拱";
}

inline const char* size_label(int idx, PetLocale loc = PetLocale::ZhHans) {
    if (loc == PetLocale::En) {
        if (idx == 0) return "Small";
        if (idx == 2) return "Large";
        return "Standard";
    }
    if (idx == 0) return "小尺寸";
    if (idx == 2) return "大尺寸";
    return (loc == PetLocale::ZhHant) ? "標準尺寸" : "标准尺寸";
}

inline const char* angle_bubble(AnglePreset preset, PetLocale loc = PetLocale::ZhHans) {
    if (preset == AnglePreset::Gemini) {
        return (loc == PetLocale::En) ? "Gemini Star" : "Gemini 四角星";
    }
    if (loc == PetLocale::En) return "Side View";
    return (loc == PetLocale::ZhHant) ? "側視角" : "侧视角";
}

inline const char* power_hint_bubble(PowerTier tier, PetLocale loc = PetLocale::ZhHans) {
    if (tier == PowerTier::Ac) {
        return (loc == PetLocale::En) ? "AC · 3D" : "外接·3D光影";
    }
    if (loc == PetLocale::En) return "Battery · 2D";
    return (loc == PetLocale::ZhHant) ? "電池·像素2D" : "离电·像素2D";
}

inline const char* power_mode_bubble(bool is_auto, PowerTier tier, PetLocale loc = PetLocale::ZhHans) {
    if (is_auto) {
        if (tier == PowerTier::Ac) {
            if (loc == PetLocale::En) return "System · 3D";
            return (loc == PetLocale::ZhHant) ? "跟隨系統 · 3D光影" : "跟随系统 · 3D光影";
        }
        if (loc == PetLocale::En) return "System · 2D Pixel";
        return (loc == PetLocale::ZhHant) ? "跟隨系統 · 像素2D" : "跟随系统 · 像素2D";
    }
    if (tier == PowerTier::Ac) {
        return (loc == PetLocale::En) ? "3D Graphics" : "3D 光影模式";
    }
    if (loc == PetLocale::En) return "2D Pixel Saver";
    return (loc == PetLocale::ZhHant) ? "2D 像素省電" : "2D 像素省电";
}

inline bool is_dev_pet(PetId p) {
    return p == PetId::GeminiChan || p == PetId::NekoChan || p == PetId::ShibaChan || p == PetId::GhostChan;
}

inline PetId next_pet(PetId p, bool dev_mode = true) {
    if (!dev_mode) {
        switch (p) {
            case PetId::Prism:  return PetId::Gemini;
            case PetId::Gemini: return PetId::Ferro;
            case PetId::Ferro:  return PetId::Mobius;
            case PetId::Mobius: return PetId::Prism;
            default:            return PetId::Prism;
        }
    }
    switch (p) {
        case PetId::Prism:      return PetId::Gemini;
        case PetId::Gemini:     return PetId::Ferro;
        case PetId::Ferro:      return PetId::Mobius;
        case PetId::Mobius:     return PetId::GeminiChan;
        case PetId::GeminiChan: return PetId::NekoChan;
        case PetId::NekoChan:   return PetId::ShibaChan;
        case PetId::ShibaChan:  return PetId::GhostChan;
        case PetId::GhostChan:  return PetId::Prism;
    }
    return PetId::Prism;
}

inline bool is_persistent_bubble(AgentState s) {
    return s == AgentState::Attention || s == AgentState::Celebrate || s == AgentState::Error;
}

inline const char* agent_state_str(AgentState s) {
    switch (s) {
        case AgentState::Idle: return "idle";
        case AgentState::Thinking: return "thinking";
        case AgentState::Streaming: return "streaming";
        case AgentState::Attention: return "attention";
        case AgentState::Celebrate: return "celebrate";
        case AgentState::Error: return "error";
        case AgentState::Sleep: return "sleep";
    }
    return "idle";
}

inline const char* default_bubble(AgentState s, PetLocale loc = PetLocale::ZhHans) {
    if (loc == PetLocale::En) {
        switch (s) {
            case AgentState::Idle: return "Standing by";
            case AgentState::Thinking: return "Thinking…";
            case AgentState::Streaming: return "Streaming…";
            case AgentState::Attention: return "Needs your input";
            case AgentState::Celebrate: return "Task complete!";
            case AgentState::Error: return "Tool error";
            case AgentState::Sleep: return "Sleeping";
        }
        return "Standing by";
    }
    if (loc == PetLocale::ZhHant) {
        switch (s) {
            case AgentState::Idle: return "隨時待命";
            case AgentState::Thinking: return "正在思考…";
            case AgentState::Streaming: return "高速輸出中";
            case AgentState::Attention: return "等你確認一下~";
            case AgentState::Celebrate: return "任務已完成！";
            case AgentState::Error: return "工具執行錯誤";
            case AgentState::Sleep: return "低功耗休眠中";
        }
        return "隨時待命";
    }
    switch (s) {
        case AgentState::Idle: return "随时待命";
        case AgentState::Thinking: return "正在思考…";
        case AgentState::Streaming: return "高速输出中";
        case AgentState::Attention: return "等你确认一下~";
        case AgentState::Celebrate: return "任务已完成！";
        case AgentState::Error: return "工具执行报错";
        case AgentState::Sleep: return "低功耗休眠中";
    }
    return "随时待命";
}

inline AgentState next_state(AgentState s) {
    switch (s) {
        case AgentState::Idle: return AgentState::Thinking;
        case AgentState::Thinking: return AgentState::Streaming;
        case AgentState::Streaming: return AgentState::Attention;
        case AgentState::Attention: return AgentState::Celebrate;
        case AgentState::Celebrate: return AgentState::Error;
        case AgentState::Error: return AgentState::Sleep;
        case AgentState::Sleep: return AgentState::Idle;
    }
    return AgentState::Idle;
}

inline float wrap_angle(float a) {
    constexpr float two_pi = PI * 2.0f;
    float r = std::fmod(a, two_pi);
    if (r > PI) r -= two_pi;
    if (r < -PI) r += two_pi;
    return r;
}

inline void smooth_damp_angle(float& pos, float& vel, float target, float omega, float dt) {
    float err = pos - target;
    float e = std::exp(-omega * dt);
    float c = vel + omega * err;
    pos = target + (err + c * dt) * e;
    vel = (vel - c * omega * dt) * e;
    if (std::fabs(pos - target) < 0.0005f && std::fabs(vel) < 0.001f) {
        pos = target;
        vel = 0.0f;
    }
}

/// Critically damped 2nd-order S-curve scalar transition (C1 smooth acceleration + graceful coast-down)
inline void smooth_damp_scalar(float& val, float& vel, float target, float omega_up, float omega_down, float dt) {
    float omega = (target >= val) ? omega_up : omega_down;
    float err = val - target;
    float e = std::exp(-omega * dt);
    float c = vel + omega * err;
    val = target + (err + c * dt) * e;
    vel = (vel - c * omega * dt) * e;
    if (std::fabs(val - target) < 0.0003f && std::fabs(vel) < 0.0008f) {
        val = target;
        vel = 0.0f;
    }
}

/// Underdamped 2nd-order spring integrator for bouncy glazed-gummy motion
inline void step_spring(float& pos, float& vel, float target, float omega, float zeta, float dt) {
    float disp = pos - target;
    float acc = -omega * omega * disp - 2.0f * zeta * omega * vel;
    vel += acc * dt;
    pos += vel * dt;
    if (std::fabs(pos - target) < 0.0004f && std::fabs(vel) < 0.0008f) {
        pos = target;
        vel = 0.0f;
    }
}

struct PetAppState {
    PetId pet = PetId::Prism;
    PetId rendered_pet = PetId::Prism;
    bool dev_mode = false;
    bool switch_active = false;
    float switch_t = 1.0f;
    bool switch_swapped = true;

    PetLocale locale = PetLocale::ZhHans;
    AgentState state = AgentState::Idle;
    PowerTier power_tier = PowerTier::Battery;
    bool power_manual = false;
    bool dark = false;
    float tok_per_sec = 64.0f;
    float smooth_tok_per_sec = 64.0f;

    int subagents = 0;
    std::array<OrbiterSlot, 10> orbiter_slots{};
    float orbiter_speed_mult = 1.0f;
    float orbiter_speed_acc = 0.0f;
    uint32_t orbiter_spawn_seq = 1;

    float growth_stage = 1.0f;
    AnglePreset angle_preset = AnglePreset::Paws;
    bool gemini_view = false;
    bool auto_orbit = false;
    float target_rot_x = -1.16f;
    float target_rot_y = 0.44f;
    float rot_x = -1.16f;
    float rot_y = 0.44f;
    bool dragging_orbit = false;
    float time = 0.0f;
    float state_changed_at = 0.0f;
    float pat_time = -10.0f;
    int pat_counter = 0;
    int display_hz = 60;
    int size_idx = 1; // default standard: 118x134
    float pixel_morph = 0.0f; // 0.0 = Full 3D (AC), 1.0 = Flat 2D Pixel Art (Battery)
    float morph_dir = 1.0f;
    std::string temp_bubble_text;
    float temp_bubble_exp = -1.0f;
    std::string custom_persistent_bubble;

    // Continuous motion integrators & damped trackers (zero snaps on tok/s or state transitions)
    float anim_bob = 0.0f;
    float anim_tint_mix = 0.0f;
    float prism_spin_y = 0.0f;
    float prism_spin_vel_y = 0.0f;
    float prism_spin_acc_y = 0.0f;
    float prism_off_rx = 0.0f;
    float prism_off_rz = 0.0f;
    float prism_tx = 0.0f;
    float prism_ty_extra = 0.0f;
    float prism_flow_phase = 0.0f;
    float prism_flow_rate = 0.25f;
    float prism_flow_acc = 0.0f;
    float prism_glow = 0.25f;
    float celebrate_start_y = 0.0f;
    float celebrate_delta_y = PI * 2.0f;
    float celebrate_start_vel_y = 0.0f;
    float ferro_phase = 0.0f;
    float ferro_speed = 0.42f;
    float ferro_speed_acc = 0.0f;
    float ferro_spin_y = 0.0f;
    float ferro_spin_vel_y = 0.0f;
    float ferro_spin_acc_y = 0.0f;
    float ferro_amp = 0.036f;
    float ferro_amp_vel = 0.0f;
    float ferro_split = 0.0f;
    float ferro_split_vel = 0.0f;
    float mobius_spin_y = 0.0f;
    float mobius_rot_rate = 0.24f;
    float mobius_rot_acc = 0.0f;
    float mobius_rz = 0.0f;
    float mobius_pulse_phase = 0.0f;
    float mobius_pulse_rate = 0.85f;
    float mobius_pulse_acc = 0.0f;
    float mobius_pulse_boost = 0.18f;
    float mobius_attention = 0.0f;

    // Shared glazed-gummy mouse physics (cursor gaze + poke wiggle + drag inertia whip)
    float gaze_target_x = 0.0f;
    float gaze_target_y = 0.0f;
    float gaze_x = 0.0f;
    float gaze_y = 0.0f;
    float gaze_vel_x = 0.0f;
    float gaze_vel_y = 0.0f;

    float wiggle_x = 0.0f;
    float wiggle_y = 0.0f;
    float wiggle_vel_x = 0.0f;
    float wiggle_vel_y = 0.0f;

    float whip_x = 0.0f;
    float whip_y = 0.0f;
    float whip_vel_x = 0.0f;
    float whip_vel_y = 0.0f;

    // Pet #4: Gemini glazed-gummy spark state
    float gemini_flow_time = 0.0f;
    float gemini_flow_rate = 0.85f;
    float gemini_flow_acc = 0.0f;
    float gemini_think_phase = 0.0f;
    float gemini_think_amp = 0.0f;
    float gemini_think_amp_vel = 0.0f;
    float gemini_spin_z = 0.0f;
    float gemini_spin_vel_z = 0.0f;
    float gemini_cw_angle = 0.0f;
    float gemini_cw_vel = 0.0f;
    float gemini_cw_acc = 0.0f;
    float gemini_cw_stop_target = 0.0f;
    bool gemini_cw_stopping = false;
    float gemini_celebrate_spin_y = 0.0f;
    float gemini_celebrate_vel_y = 0.0f;

    void sync_pixel_morph_immediate() {
        pixel_morph = (power_tier == PowerTier::Battery) ? 1.0f : 0.0f;
    }

    float eased_pixel_morph() const {
        float m = clampf(pixel_morph, 0.0f, 1.0f);
        return m * m * (3.0f - 2.0f * m);
    }

    bool is_morphing() const {
        float target = (power_tier == PowerTier::Battery) ? 1.0f : 0.0f;
        return std::fabs(pixel_morph - target) > 0.001f;
    }

    bool has_active_orbiters() const {
        if (subagents > 0) return true;
        for (const auto& s : orbiter_slots) {
            if (s.phase != OrbiterPhase::Inactive) return true;
        }
        return false;
    }

    void switch_to_pet(PetId next, bool immediate = false) {
        if (immediate) {
            pet = next;
            rendered_pet = next;
            switch_active = false;
            switch_t = 1.0f;
            switch_swapped = true;
            return;
        }
        if (next == pet && !switch_active) return;
        pet = next;
        if (!switch_active) {
            switch_active = true;
            switch_t = 0.0f;
            switch_swapped = false;
        } else if (!switch_swapped) {
            // Still collapsing into orb: simply retarget upcoming release seamlessly
        } else {
            // Already expanding new pet: mirror smoothly back into collapse phase
            switch_t = clampf(0.90f - switch_t, 0.16f, 0.42f);
            switch_swapped = false;
        }
    }

    /// Seamless mutually-exclusive 3-stage morph-to-orb & bloom-from-orb visuals (R_ndc = 0.245)
    PetSwitchVisuals pet_switch_visuals() const {
        if (!switch_active) return {false, 0.0f, 1.0f, 0.0f};
        float t = clampf(switch_t, 0.0f, 1.0f);

        // Phase 1 (0.00 .. 0.42): Old pet organically sphericalizes & contracts into compact orb
        if (t < 0.42f) {
            float u = t / 0.42f;
            float s = u * u * (3.0f - 2.0f * u);
            float pre_scale = (u < 0.22f) ? (1.0f + 0.04f * std::sin((u / 0.22f) * PI)) : 1.0f;
            return {false, s, pre_scale, 0.0f};
        }

        // Phase 2 (0.42 .. 0.54): Single pure glazed-gummy sphere beat (gentle gather & spring charge)
        if (t < 0.54f) {
            float p = (t - 0.42f) / 0.12f;
            float pulse = -0.042f * std::sin(p * PI) + 0.018f * p;
            return {true, 1.0f, 0.0f, 0.472f + pulse};
        }

        // Phase 3 (0.54 .. 1.00): New pet blooms directly OUT of that exact sphere (ballAmt 1 -> 0)
        float v = (t - 0.54f) / 0.46f;
        float ball_amt = std::pow(1.0f - v, 2.2f);
        float bloom;
        if (v < 0.18f) {
            bloom = 1.0f + 0.04f * (1.0f - v / 0.18f);
        } else {
            float b = (v - 0.18f) / 0.82f;
            bloom = 1.0f + 0.085f * std::sin(b * PI) * std::exp(-b * 1.9f);
        }
        return {false, ball_amt, bloom, 0.0f};
    }

    void set_angle_preset(AnglePreset preset) {
        angle_preset = preset;
        auto_orbit = false;
        if (preset == AnglePreset::Paws) {
            target_rot_x = -1.16f;
            target_rot_y = 0.44f;
        } else {
            target_rot_x = 0.0f;
            target_rot_y = 0.0f;
        }
    }

    void show_temp_bubble(const std::string& text, float duration = 1.8f) {
        temp_bubble_text = text;
        temp_bubble_exp = time + duration;
    }

    void set_state(AgentState next, const std::string& custom_bubble = "") {
        if (next == state) {
            if (is_persistent_bubble(next)) {
                custom_persistent_bubble = custom_bubble;
                temp_bubble_exp = -1.0f;
            } else if (!custom_bubble.empty()) {
                show_temp_bubble(custom_bubble, 2.0f);
            }
            return;
        }
        AgentState prev = state;
        state = next;
        state_changed_at = time;

        if (next == AgentState::Celebrate || next == AgentState::Idle || next == AgentState::Attention) {
            if (!dragging_orbit && !gemini_view && pet == PetId::Prism && power_tier != PowerTier::Battery) {
                set_angle_preset(AnglePreset::Paws);
            }
        }

        if (next == AgentState::Celebrate) {
            float rem = wrap_angle(prism_spin_y);
            prism_spin_y = rem;
            celebrate_start_y = rem;
            float target_y = (rem <= 0.0f) ? (PI * 2.0f) : (PI * 4.0f);
            celebrate_delta_y = target_y - rem;
            celebrate_start_vel_y = std::max(0.0f, prism_spin_vel_y);
        } else if (next != AgentState::Thinking && next != AgentState::Streaming) {
            prism_spin_y = wrap_angle(prism_spin_y);
            if (prev == AgentState::Celebrate) {
                prism_spin_vel_y = 0.0f;
            }
        }

        if (is_persistent_bubble(next)) {
            custom_persistent_bubble = custom_bubble;
            temp_bubble_exp = -1.0f;
        } else {
            custom_persistent_bubble.clear();
            bool was_work = (prev == AgentState::Thinking || prev == AgentState::Streaming);
            bool is_work = (next == AgentState::Thinking || next == AgentState::Streaming);
            if (!(was_work && is_work && custom_bubble.empty())) {
                show_temp_bubble(custom_bubble.empty() ? default_bubble(next, locale) : custom_bubble, 2.0f);
            }
        }
    }

    void update_cursor_gaze(float nx, float ny, bool active) {
        if (active && !dragging_orbit) {
            gaze_target_x = clampf(nx, -1.0f, 1.0f);
            gaze_target_y = clampf(ny, -1.0f, 1.0f);
        } else {
            gaze_target_x = 0.0f;
            gaze_target_y = 0.0f;
        }
    }

    void inject_drag_impulse(float dx, float dy) {
        float ix = clampf(-dx * 0.014f, -0.85f, 0.85f);
        float iy = clampf(-dy * 0.014f, -0.85f, 0.85f);
        whip_vel_x = clampf(whip_vel_x + ix * 9.0f, -4.2f, 4.2f);
        whip_vel_y = clampf(whip_vel_y + iy * 9.0f, -4.2f, 4.2f);
    }

    void trigger_pat(float nx = 0.0f, float ny = 0.0f, bool show_bubble = true) {
        pat_time = time;
        ++pat_counter;
        float dir_x = (std::fabs(nx) > 0.06f) ? nx : ((pat_counter % 2 == 0) ? 0.55f : -0.55f);
        float dir_y = (std::fabs(ny) > 0.06f) ? ny : 0.45f;
        wiggle_vel_x += clampf(dir_x * 4.6f, -3.8f, 3.8f);
        wiggle_vel_y += clampf(dir_y * 4.6f, -3.8f, 3.8f);
        whip_vel_y += 1.6f;
        if (!show_bubble) return;

        static const char* PRISM_ZH[3]      = {"四爪稳稳悬停 ✓", "Q弹糖霜果冻！", "双击回到会话"};
        static const char* FERRO_ZH[3]      = {"流光共振中 ✨", "液态Q弹回弹！", "波纹同步完成"};
        static const char* MOBIUS_ZH[3]     = {"拓扑零损耗", "引力核已充能", "果冻轨道畅通"};
        static const char* GEMINI_ZH[3]     = {"双子星芒Q弹 ✨", "戳我一下会晃哦~", "双击直达状态会话"};
        static const char* GEMINICHAN_ZH[3] = {"星芒充能中~ ✦", "呜哇~ 别揉双马尾啦", "你的想法超棒的！"};
        static const char* NEKO_ZH[3]       = {"呼噜呼噜~ 🐾", "小鱼干准备好了吗？", "再摸一下耳朵~"};
        static const char* SHIBA_ZH[3]      = {"汪！开心摇尾巴~", "肉垫软乎乎的！", "团子随时待命 🐕"};
        static const char* GHOST_ZH[3]      = {"飘呀飘~ 👻", "灯笼亮着陪你呢", "皇冠要掉啦~"};

        static const char* PRISM_TW[3]      = {"四爪穩穩懸停 ✓", "Q彈糖霜果凍！", "雙擊回到對話"};
        static const char* FERRO_TW[3]      = {"流光共振中 ✨", "液態Q彈回彈！", "波紋同步完成"};
        static const char* MOBIUS_TW[3]     = {"拓撲零損耗", "引力核已充能", "果凍軌道暢通"};
        static const char* GEMINI_TW[3]     = {"雙子星芒Q彈 ✨", "戳我一下會晃喔~", "雙擊直達狀態對話"};
        static const char* GEMINICHAN_TW[3] = {"星芒充能中~ ✦", "嗚哇~ 別揉雙馬尾啦", "你的想法超棒的！"};
        static const char* NEKO_TW[3]       = {"呼嚕呼嚕~ 🐾", "小魚乾準備好了嗎？", "再摸一下耳朵~"};
        static const char* SHIBA_TW[3]      = {"汪！開心搖尾巴~", "肉墊軟乎乎的！", "糰子隨時待命 🐕"};
        static const char* GHOST_TW[3]      = {"飄呀飄~ 👻", "燈籠亮著陪你呢", "皇冠要掉啦~"};

        static const char* PRISM_EN[3]      = {"Hovering steady ✓", "Bouncy gummy!", "Double-click to open"};
        static const char* FERRO_EN[3]      = {"Aurora resonating ✨", "Bouncy gummy orb!", "Ripples synced"};
        static const char* MOBIUS_EN[3]     = {"Zero-loss loop", "Core charged", "Pulse orbit clear"};
        static const char* GEMINI_EN[3]     = {"Squishy Gemini Spark ✨", "Boing! Feels soft~", "Double-click to jump"};
        static const char* GEMINICHAN_EN[3] = {"Starlight charged~ ✦", "Hey~ mind the twin-tails!", "Great idea!"};
        static const char* NEKO_EN[3]       = {"Purr purr~ 🐾", "Got any fish treats?", "Scratch my ears more~"};
        static const char* SHIBA_EN[3]      = {"Woof! Wagging happily~", "Squishy paw pads!", "Shiba ready to go 🐕"};
        static const char* GHOST_EN[3]      = {"Floating by~ 👻", "Lantern lit for you", "Whoa, my crown!"};

        const char** arr = PRISM_ZH;
        if (locale == PetLocale::En) {
            if (pet == PetId::Prism) arr = PRISM_EN;
            else if (pet == PetId::Ferro) arr = FERRO_EN;
            else if (pet == PetId::Mobius) arr = MOBIUS_EN;
            else if (pet == PetId::Gemini) arr = GEMINI_EN;
            else if (pet == PetId::GeminiChan) arr = GEMINICHAN_EN;
            else if (pet == PetId::NekoChan) arr = NEKO_EN;
            else if (pet == PetId::ShibaChan) arr = SHIBA_EN;
            else arr = GHOST_EN;
        } else if (locale == PetLocale::ZhHant) {
            if (pet == PetId::Prism) arr = PRISM_TW;
            else if (pet == PetId::Ferro) arr = FERRO_TW;
            else if (pet == PetId::Mobius) arr = MOBIUS_TW;
            else if (pet == PetId::Gemini) arr = GEMINI_TW;
            else if (pet == PetId::GeminiChan) arr = GEMINICHAN_TW;
            else if (pet == PetId::NekoChan) arr = NEKO_TW;
            else if (pet == PetId::ShibaChan) arr = SHIBA_TW;
            else arr = GHOST_TW;
        } else {
            if (pet == PetId::Prism) arr = PRISM_ZH;
            else if (pet == PetId::Ferro) arr = FERRO_ZH;
            else if (pet == PetId::Mobius) arr = MOBIUS_ZH;
            else if (pet == PetId::Gemini) arr = GEMINI_ZH;
            else if (pet == PetId::GeminiChan) arr = GEMINICHAN_ZH;
            else if (pet == PetId::NekoChan) arr = NEKO_ZH;
            else if (pet == PetId::ShibaChan) arr = SHIBA_ZH;
            else arr = GHOST_ZH;
        }
        show_temp_bubble(arr[pat_counter % 3], 1.8f);
    }

    std::optional<BubbleSpec> active_bubble() const {
        if (time < temp_bubble_exp && !temp_bubble_text.empty()) {
            return BubbleSpec{temp_bubble_text, BubbleTone::Normal, dark};
        }
        if (is_persistent_bubble(state)) {
            std::string txt = custom_persistent_bubble.empty()
                ? default_bubble(state, locale)
                : custom_persistent_bubble;
            BubbleTone tone = (state == AgentState::Attention) ? BubbleTone::Attention
                            : (state == AgentState::Celebrate) ? BubbleTone::Celebrate
                            : BubbleTone::Error;
            return BubbleSpec{txt, tone, dark};
        }
        return std::nullopt;
    }

    void state_tint(float out_rgb[3], float& out_mix) const {
        if (anim_tint_mix > 0.002f) {
            out_rgb[0] = 1.0f; out_rgb[1] = 0.26f; out_rgb[2] = 0.24f;
            out_mix = anim_tint_mix;
            return;
        }
        out_rgb[0] = out_rgb[1] = out_rgb[2] = 1.0f;
        out_mix = 0.0f;
    }

    bool can_zero_draw_sleep() const {
        if (is_morphing() || switch_active) return false;
        if (pet == PetId::Prism) {
            bool celebrate_settled = (state == AgentState::Celebrate && (time - state_changed_at) > 2.3f);
            bool idle_can_sleep = (state == AgentState::Idle && power_tier == PowerTier::Battery);
            if (!idle_can_sleep && state != AgentState::Sleep && !celebrate_settled) return false;
            if (std::fabs(wrap_angle(prism_spin_y)) > 0.015f || std::fabs(prism_spin_vel_y) > 0.02f) return false;
            if (std::fabs(prism_off_rx) > 0.015f || std::fabs(prism_off_rz) > 0.015f || std::fabs(prism_tx) > 0.01f) return false;
        } else if (state != AgentState::Sleep) {
            return false;
        } else if (pet == PetId::Ferro) {
            if (std::fabs(ferro_spin_vel_y) > 0.015f || std::fabs(ferro_amp_vel) > 0.008f) return false;
        } else if (pet == PetId::Gemini) {
            if (std::fabs(gemini_cw_vel) > 0.015f || std::fabs(wrap_angle(gemini_cw_angle)) > 0.015f || gemini_cw_stopping) return false;
        }
        if (dragging_orbit || auto_orbit) return false;
        if (has_active_orbiters()) return false;
        if (time - pat_time < 0.9f) return false;
        if (time < temp_bubble_exp) return false;
        if (std::fabs(target_rot_x - rot_x) > 0.012f || std::fabs(target_rot_y - rot_y) > 0.012f) return false;
        if (std::fabs(gaze_x - gaze_target_x) > 0.005f || std::fabs(gaze_y - gaze_target_y) > 0.005f) return false;
        if (std::fabs(gaze_x) > 0.005f || std::fabs(gaze_y) > 0.005f) return false;
        if (std::fabs(wiggle_x) > 0.003f || std::fabs(wiggle_y) > 0.003f ||
            std::fabs(wiggle_vel_x) > 0.005f || std::fabs(wiggle_vel_y) > 0.005f) return false;
        if (std::fabs(whip_x) > 0.003f || std::fabs(whip_y) > 0.003f ||
            std::fabs(whip_vel_x) > 0.005f || std::fabs(whip_vel_y) > 0.005f) return false;
        return true;
    }

    int target_fps() const {
        int hz = std::max(60, display_hz);
        if (is_morphing() || switch_active) return std::min(60, hz);
        bool interactive = dragging_orbit
            || std::fabs(target_rot_x - rot_x) > 0.01f
            || std::fabs(target_rot_y - rot_y) > 0.01f;
        if (power_tier == PowerTier::Ac) {
            if (state == AgentState::Sleep) return 15;
            if (interactive) return hz;
            if (state == AgentState::Idle && !has_active_orbiters()) return std::min(60, hz);
            return hz > 120 ? (hz / 2) : hz;
        } else {
            if (state == AgentState::Sleep) return 8;
            if (pet == PetId::Gemini) {
                if (state == AgentState::Streaming) return 24;
                if (state == AgentState::Thinking || gemini_cw_stopping) return 16;
            }
            if (has_active_orbiters()) return 18;
            if (state == AgentState::Attention || state == AgentState::Streaming ||
                state == AgentState::Error || (time - pat_time) < 0.7f) {
                return 12;
            }
            return 8;
        }
    }

    static float orbiter_unit_rand(uint32_t salt) {
        uint32_t h = salt * 2654435761u;
        h ^= (h >> 13);
        h *= 1274126177u;
        h ^= (h >> 16);
        return static_cast<float>(h & 0xFFFFu) / 65535.0f;
    }

    float orbiter_inst_speed(const OrbiterSlot& s) const {
        float drift = 1.0f + 0.12f * std::sin(time * s.speed_drift_freq + s.speed_drift_phase);
        return s.base_speed * drift * orbiter_speed_mult;
    }

    struct OrbiterProj { float x, y, z, vx, vy; };

    static OrbiterProj orbiter_project(const OrbiterSlot& s, float r_scale, float dr_per_sec, float dtheta_per_sec) {
        float r = s.orbit_r * r_scale;
        float sa = std::sin(s.angle), ca = std::cos(s.angle);
        float st = std::sin(s.tilt), ct = std::cos(s.tilt);
        float sr = std::sin(s.roll), cr = std::cos(s.roll);

        float lx = ca * r;
        float lz0 = sa * r;
        float ly1 = lz0 * st;
        float lz = lz0 * ct;
        float x0 = lx * cr - ly1 * sr;
        float y0 = lx * sr + ly1 * cr;

        float dlx = dr_per_sec * ca - r * sa * dtheta_per_sec;
        float dlz0 = dr_per_sec * sa + r * ca * dtheta_per_sec;
        float dly1 = dlz0 * st;
        float vx0 = dlx * cr - dly1 * sr;
        float vy0 = dlx * sr + dly1 * cr;
        return {x0, -y0 + 0.02f, lz, vx0, -vy0};
    }

    void apply_orbiter_body_impulse(float dir_x, float dir_y, float strength, bool is_absorb) {
        float len = std::max(0.001f, std::hypot(dir_x, dir_y));
        float nx = dir_x / len;
        float ny = dir_y / len;
        float w_gain = is_absorb ? (2.35f * strength) : (1.15f * strength);
        float h_gain = is_absorb ? (1.55f * strength) : (0.75f * strength);
        wiggle_vel_x = clampf(wiggle_vel_x + nx * w_gain, -4.4f, 4.4f);
        wiggle_vel_y = clampf(wiggle_vel_y + (ny - (is_absorb ? 0.55f : 0.0f)) * w_gain, -4.4f, 4.4f);
        whip_vel_x = clampf(whip_vel_x + nx * h_gain, -3.6f, 3.6f);
        whip_vel_y = clampf(whip_vel_y + (ny - (is_absorb ? 0.72f : 0.0f)) * h_gain, -3.6f, 3.6f);
    }

    void step_orbiters(float dt) {
        const int target_count = std::clamp(subagents, 0, 10);
        constexpr float two_pi = PI * 2.0f;

        float target_speed_mult = 0.96f;
        switch (state) {
            case AgentState::Streaming:
                target_speed_mult = 1.48f + std::min(0.72f, std::max(0.0f, smooth_tok_per_sec - 60.0f) / 140.0f);
                break;
            case AgentState::Thinking: target_speed_mult = 1.22f; break;
            case AgentState::Celebrate: target_speed_mult = 1.55f; break;
            case AgentState::Sleep: target_speed_mult = 0.78f; break;
            default: target_speed_mult = 0.96f; break;
        }
        smooth_damp_scalar(orbiter_speed_mult, orbiter_speed_acc, target_speed_mult, 3.4f, 1.9f, dt);

        std::vector<int> active_idx;
        active_idx.reserve(10);
        for (int i = 0; i < 10; ++i) {
            if (orbiter_slots[i].phase == OrbiterPhase::Spawning || orbiter_slots[i].phase == OrbiterPhase::Orbiting) {
                active_idx.push_back(i);
            }
        }

        if (static_cast<int>(active_idx.size()) < target_count) {
            int need = target_count - static_cast<int>(active_idx.size());
            int stagger_idx = 0;
            std::vector<int> candidates;
            candidates.reserve(10);
            for (int i = 0; i < 10; ++i) if (orbiter_slots[i].phase == OrbiterPhase::Inactive) candidates.push_back(i);
            for (int i = 0; i < 10; ++i) if (orbiter_slots[i].phase == OrbiterPhase::Returning) candidates.push_back(i);

            for (int idx : candidates) {
                if (need <= 0) break;
                orbiter_spawn_seq += 1u;
                uint32_t seed_base = orbiter_spawn_seq * 31u + static_cast<uint32_t>(idx * 97) + static_cast<uint32_t>(time * 1000.0f);
                float r1 = orbiter_unit_rand(seed_base + 1u);
                float r2 = orbiter_unit_rand(seed_base + 2u);
                float r3 = orbiter_unit_rand(seed_base + 3u);
                float r4 = orbiter_unit_rand(seed_base + 4u);
                float r5 = orbiter_unit_rand(seed_base + 5u);
                float r6 = orbiter_unit_rand(seed_base + 6u);
                float r7 = orbiter_unit_rand(seed_base + 7u);

                OrbiterSlot& s = orbiter_slots[idx];
                s.phase = OrbiterPhase::Spawning;
                s.t = 0.0f;
                s.delay = static_cast<float>(stagger_idx) * 0.06f;
                s.split_kicked = false;
                float base_ang = (two_pi / static_cast<float>(std::max(1, target_count))) * static_cast<float>(idx)
                    + (r1 - 0.5f) * 0.55f + time * 0.35f;
                s.angle = std::fmod(base_ang, two_pi);
                s.orbit_r = 0.56f + r2 * 0.19f;
                s.tilt = 0.16f + r3 * 0.24f;
                float roll_sign = (((idx + static_cast<int>(orbiter_spawn_seq)) & 1) == 0) ? 1.0f : -1.0f;
                s.roll = roll_sign * (0.14f + r4 * 0.24f);
                float kepler_bias = (0.655f - s.orbit_r) * 0.9f;
                s.base_speed = clampf(1.32f + (r5 - 0.5f) * 0.66f + kepler_bias, 0.95f, 1.75f);
                s.speed_drift_freq = 0.35f + r6 * 0.50f;
                s.speed_drift_phase = r7 * two_pi;
                s.size_scale = 0.90f + r1 * 0.22f;
                s.cur_r_scale = 0.14f;
                s.ret_start_r_scale = 1.0f;
                --need;
                ++stagger_idx;
            }
        } else if (static_cast<int>(active_idx.size()) > target_count) {
            int drop = static_cast<int>(active_idx.size()) - target_count;
            int stagger_idx = 0;
            for (auto it = active_idx.rbegin(); it != active_idx.rend() && drop > 0; ++it) {
                OrbiterSlot& s = orbiter_slots[*it];
                float start_scale = (s.phase == OrbiterPhase::Spawning) ? std::max(0.16f, s.cur_r_scale) : 1.0f;
                s.phase = OrbiterPhase::Returning;
                s.t = 0.0f;
                s.delay = static_cast<float>(stagger_idx) * 0.075f;
                s.ret_start_r_scale = start_scale;
                s.cur_r_scale = start_scale;
                --drop;
                ++stagger_idx;
            }
        }

        constexpr float launch_dur = 0.72f;
        constexpr float deorbit_dur = 0.78f;
        for (int i = 0; i < 10; ++i) {
            OrbiterSlot& s = orbiter_slots[i];
            if (s.phase == OrbiterPhase::Inactive) continue;
            if (s.phase == OrbiterPhase::Spawning) {
                if (s.delay > 0.0f) {
                    s.delay = std::max(0.0f, s.delay - dt);
                    continue;
                }
                if (!s.split_kicked) {
                    s.split_kicked = true;
                    auto p0 = orbiter_project(s, 0.45f, 0.0f, orbiter_inst_speed(s));
                    apply_orbiter_body_impulse(-p0.x, -p0.y, 0.62f, false);
                }
                float u = clampf(s.t, 0.0f, 1.0f);
                float turn_ease = std::min(1.0f, u / 0.85f);
                float turn_smooth = turn_ease * turn_ease * (3.0f - 2.0f * turn_ease);
                float dtheta = orbiter_inst_speed(s) * (0.34f + 0.66f * turn_smooth);
                s.angle += dt * dtheta;
                if (s.angle >= two_pi) s.angle = std::fmod(s.angle, two_pi);
                s.t += dt / launch_dur;
                float u_next = clampf(s.t, 0.0f, 1.0f);
                float climb_ease = 1.0f - std::pow(1.0f - u_next, 2.35f);
                s.cur_r_scale = 0.14f + 0.86f * climb_ease;
                if (s.t >= 1.0f) {
                    s.t = 1.0f;
                    s.cur_r_scale = 1.0f;
                    s.phase = OrbiterPhase::Orbiting;
                }
            } else if (s.phase == OrbiterPhase::Orbiting) {
                s.angle += dt * orbiter_inst_speed(s);
                if (s.angle >= two_pi) s.angle = std::fmod(s.angle, two_pi);
                s.cur_r_scale = 1.0f;
            } else if (s.phase == OrbiterPhase::Returning) {
                if (s.delay > 0.0f) {
                    s.delay = std::max(0.0f, s.delay - dt);
                    s.angle += dt * orbiter_inst_speed(s);
                    if (s.angle >= two_pi) s.angle = std::fmod(s.angle, two_pi);
                    continue;
                }
                float u = clampf(s.t, 0.0f, 1.0f);
                float dtheta = orbiter_inst_speed(s) * (1.0f + 1.95f * u * u);
                s.angle += dt * dtheta;
                if (s.angle >= two_pi) s.angle = std::fmod(s.angle, two_pi);
                float decay = std::pow(u, 2.05f);
                float dr_per_sec = -s.orbit_r * s.ret_start_r_scale * 2.05f * std::pow(std::max(u, 0.001f), 1.05f) / deorbit_dur;
                auto p_cur = orbiter_project(s, std::max(0.02f, s.ret_start_r_scale * (1.0f - decay)), dr_per_sec, dtheta);
                s.last_vx = p_cur.vx;
                s.last_vy = p_cur.vy;

                s.t += dt / deorbit_dur;
                float u_next = clampf(s.t, 0.0f, 1.0f);
                s.cur_r_scale = std::max(0.0f, s.ret_start_r_scale * (1.0f - std::pow(u_next, 2.05f)));
                if (s.t >= 1.0f) {
                    apply_orbiter_body_impulse(s.last_vx, s.last_vy, 0.85f, true);
                    s.phase = OrbiterPhase::Inactive;
                    s.t = 0.0f;
                    s.cur_r_scale = 0.0f;
                }
            }
        }
    }

    void step(float dt) {
        time += dt;
        if (time >= temp_bubble_exp && !temp_bubble_text.empty()) {
            temp_bubble_text.clear();
        }
        float target_morph = (power_tier == PowerTier::Battery) ? 1.0f : 0.0f;
        if (pixel_morph != target_morph) {
            constexpr float rate = 1.0f / 0.72f;
            if (pixel_morph < target_morph) {
                morph_dir = 1.0f;
                pixel_morph = std::min(target_morph, pixel_morph + dt * rate);
            } else {
                morph_dir = -1.0f;
                pixel_morph = std::max(target_morph, pixel_morph - dt * rate);
            }
        }
        if (switch_active) {
            float prev_t = switch_t;
            switch_t += dt / 0.56f;
            if (!switch_swapped && switch_t >= 0.48f) {
                rendered_pet = pet;
                switch_swapped = true;
            }
            if (switch_swapped && switch_t >= 0.54f && prev_t < 0.54f) {
                wiggle_vel_y = clampf(wiggle_vel_y + 1.35f, -3.2f, 3.2f);
                whip_vel_y = clampf(whip_vel_y + 0.75f, -2.6f, 2.6f);
            }
            if (switch_t >= 1.0f) {
                switch_t = 1.0f;
                switch_active = false;
                rendered_pet = pet;
            }
        }
        if (auto_orbit && !dragging_orbit) {
            float phase = time * 0.78f;
            target_rot_x = -PI * 0.25f - PI * 0.25f * std::cos(phase);
            target_rot_y = std::fmod(time * 0.55f, PI * 2.0f);
        }
        if (!dragging_orbit) {
            float k = 1.0f - std::exp(-dt * 10.5f);
            rot_x += (target_rot_x - rot_x) * k;
            rot_y += (target_rot_y - rot_y) * k;
            if (std::fabs(target_rot_x - rot_x) <= 0.012f) rot_x = target_rot_x;
            if (std::fabs(target_rot_y - rot_y) <= 0.012f) rot_y = target_rot_y;
        }

        // Continuous motion integration & damped trackers
        float k_tok = 1.0f - std::exp(-dt * 2.5f);
        smooth_tok_per_sec += (tok_per_sec - smooth_tok_per_sec) * k_tok;
        float k_pose = 1.0f - std::exp(-dt * 6.5f);
        float k_glow = 1.0f - std::exp(-dt * 4.5f);

        bool static_pose = (pet == PetId::Prism) && (
            (state == AgentState::Idle && power_tier == PowerTier::Battery) ||
            state == AgentState::Sleep ||
            (state == AgentState::Celebrate && (time - state_changed_at) > 1.8f)
        );

        float target_bob = static_pose ? 0.0f : (
            state == AgentState::Sleep ? std::sin(time * 1.1f) * 0.025f :
            state == AgentState::Idle ? std::sin(time * 1.15f) * 0.022f :
            state == AgentState::Attention ? std::fabs(std::sin(time * 4.5f)) * 0.12f :
            std::sin(time * 2.1f) * 0.05f
        );
        anim_bob += (target_bob - anim_bob) * k_pose;

        float target_tint = (state == AgentState::Error) ? (0.32f + 0.14f * std::sin(time * 10.0f)) : 0.0f;
        anim_tint_mix += (target_tint - anim_tint_mix) * k_glow;

        // 1. Prism continuous motion
        float prism_speed_f = (state == AgentState::Streaming) ? (smooth_tok_per_sec / 45.0f) : 1.0f;
        float target_off_rx = 0.0f;
        float target_off_rz = 0.0f;
        float target_tx = 0.0f;
        float target_ty_extra = (state == AgentState::Sleep && !static_pose) ? -0.08f : 0.0f;

        if (!dragging_orbit && !auto_orbit) {
            if (state == AgentState::Thinking) {
                smooth_damp_scalar(prism_spin_vel_y, prism_spin_acc_y, 0.85f, 4.0f, 2.2f, dt);
                prism_spin_y += prism_spin_vel_y * dt;
                target_off_rx = std::sin(time * 1.1f) * 0.24f;
            } else if (state == AgentState::Streaming) {
                float target_vel = 2.6f + prism_speed_f * 1.15f;
                smooth_damp_scalar(prism_spin_vel_y, prism_spin_acc_y, target_vel, 4.2f, 2.2f, dt);
                prism_spin_y += prism_spin_vel_y * dt;
                target_off_rz = std::sin(time * 3.8f) * 0.08f;
            } else if (state == AgentState::Celebrate) {
                constexpr float dur = 1.45f;
                float cage = std::max(0.0f, time - state_changed_at);
                if (cage < dur) {
                    float u = cage / dur;
                    float s0 = std::min(celebrate_start_vel_y * dur, celebrate_delta_y * 2.2f);
                    float u2 = u * u;
                    float u3 = u2 * u;
                    float prog = (u3 - 2.0f * u2 + u) * s0 + (-2.0f * u3 + 3.0f * u2) * celebrate_delta_y;
                    float deriv = ((3.0f * u2 - 4.0f * u + 1.0f) * s0 + (-6.0f * u2 + 6.0f * u) * celebrate_delta_y) / dur;
                    prism_spin_y = celebrate_start_y + prog;
                    prism_spin_vel_y = deriv;
                    target_off_rx = std::sin(u * PI) * 0.26f;
                } else {
                    prism_spin_y = 0.0f;
                    prism_spin_vel_y = 0.0f;
                    target_off_rx = 0.0f;
                }
            } else if (state == AgentState::Idle) {
                float target_spin = static_pose ? 0.0f : (std::sin(time * 0.55f) * 0.11f);
                smooth_damp_angle(prism_spin_y, prism_spin_vel_y, target_spin, 6.5f, dt);
                target_off_rx = static_pose ? 0.0f : (std::cos(time * 0.42f) * 0.022f);
            } else if (state == AgentState::Error) {
                smooth_damp_angle(prism_spin_y, prism_spin_vel_y, 0.0f, 7.5f, dt);
                float ph = std::fmod(time - state_changed_at, 2.4f);
                target_tx = std::sin(time * 32.0f) * 0.07f * std::exp(-std::fabs(ph) * 2.4f);
            } else if (state == AgentState::Sleep) {
                smooth_damp_angle(prism_spin_y, prism_spin_vel_y, 0.0f, 5.5f, dt);
                target_off_rx = 0.08f;
            } else {
                smooth_damp_angle(prism_spin_y, prism_spin_vel_y, 0.0f, 7.0f, dt);
            }
        } else {
            prism_spin_y = wrap_angle(prism_spin_y);
            prism_spin_vel_y = 0.0f;
            prism_spin_acc_y = 0.0f;
        }

        prism_off_rx += (target_off_rx - prism_off_rx) * k_pose;
        prism_off_rz += (target_off_rz - prism_off_rz) * k_pose;
        prism_tx += (target_tx - prism_tx) * (1.0f - std::exp(-dt * 18.0f));
        prism_ty_extra += (target_ty_extra - prism_ty_extra) * k_pose;

        float target_flow_rate = static_pose ? 0.0f : (
            state == AgentState::Streaming ? (2.4f * prism_speed_f) :
            state == AgentState::Thinking ? 1.2f :
            state == AgentState::Idle ? 0.25f : 0.45f
        );
        smooth_damp_scalar(prism_flow_rate, prism_flow_acc, target_flow_rate, 4.0f, 2.1f, dt);
        prism_flow_phase += prism_flow_rate * dt;

        float target_glow = (state == AgentState::Streaming) ? 0.9f
            : (state == AgentState::Celebrate) ? 1.2f
            : (state == AgentState::Sleep) ? -0.25f : 0.25f;
        prism_glow += (target_glow - prism_glow) * k_glow;

        // 2. Ferro continuous phase, spin & surging deformation with asymmetric S-curve transitions
        float target_f_speed = (state == AgentState::Streaming) ? (0.98f + smooth_tok_per_sec / 42.0f)
            : (state == AgentState::Thinking) ? 1.35f : (state == AgentState::Sleep) ? 0.35f : (state == AgentState::Idle) ? 0.42f : 0.85f;
        float target_f_spin = (state == AgentState::Streaming && !dragging_orbit && !auto_orbit)
            ? (0.42f + std::min(0.45f, smooth_tok_per_sec / 160.0f)) : 0.0f;
        float target_f_amp = (state == AgentState::Streaming)
            ? std::min(0.112f, 0.104f + std::max(0.0f, smooth_tok_per_sec - 60.0f) * 0.00012f)
            : (state == AgentState::Thinking) ? 0.08f
            : (state == AgentState::Error) ? 0.105f : (state == AgentState::Sleep) ? 0.02f : (state == AgentState::Idle) ? 0.036f : 0.05f;
        float target_f_split = (state == AgentState::Attention) ? 1.0f : (state == AgentState::Streaming) ? 0.45f : 0.0f;
        smooth_damp_scalar(ferro_speed, ferro_speed_acc, target_f_speed, 4.0f, 2.0f, dt);
        ferro_phase += ferro_speed * dt;
        smooth_damp_scalar(ferro_spin_vel_y, ferro_spin_acc_y, target_f_spin, 3.8f, 1.9f, dt);
        ferro_spin_y += ferro_spin_vel_y * dt;
        smooth_damp_scalar(ferro_amp, ferro_amp_vel, target_f_amp, 3.6f, 1.9f, dt);
        smooth_damp_scalar(ferro_split, ferro_split_vel, target_f_split, 4.0f, 2.2f, dt);

        // 3. Mobius continuous rotation & pulse with S-curve transitions
        float mob_speed_f = (state == AgentState::Streaming) ? (smooth_tok_per_sec / 40.0f) : 1.0f;
        float target_m_rot = (state == AgentState::Sleep) ? 0.14f : (state == AgentState::Idle) ? 0.24f : (0.55f * mob_speed_f);
        smooth_damp_scalar(mobius_rot_rate, mobius_rot_acc, target_m_rot, 4.0f, 2.1f, dt);
        mobius_spin_y += mobius_rot_rate * dt;
        float target_m_rz = (state == AgentState::Idle) ? (std::sin(time * 0.42f) * 0.09f) : (std::sin(time * 0.7f) * 0.14f);
        if (state == AgentState::Error) {
            float ph = std::fmod(time - state_changed_at, 2.4f);
            target_m_rz += std::sin(time * 30.0f) * 0.15f * std::exp(-std::fabs(ph) * 2.4f);
        }
        mobius_rz += (target_m_rz - mobius_rz) * k_pose;
        float target_m_pulse = (state == AgentState::Streaming) ? (3.0f + mob_speed_f * 2.8f)
            : (state == AgentState::Thinking) ? 3.6f : (state == AgentState::Idle) ? 0.85f : 1.5f;
        smooth_damp_scalar(mobius_pulse_rate, mobius_pulse_acc, target_m_pulse, 4.0f, 2.1f, dt);
        mobius_pulse_phase += mobius_pulse_rate * dt;
        float target_m_boost = (state == AgentState::Streaming) ? 1.0f
            : (state == AgentState::Celebrate) ? 1.2f : (state == AgentState::Thinking) ? 0.65f : 0.18f;
        mobius_pulse_boost += (target_m_boost - mobius_pulse_boost) * k_glow;
        float target_m_attn = (state == AgentState::Attention) ? 0.24f : 0.0f;
        mobius_attention += (target_m_attn - mobius_attention) * k_glow;

        // 4. Shared glazed-gummy mouse & drag spring physics
        step_spring(gaze_x, gaze_vel_x, gaze_target_x, 8.5f, 0.78f, dt);
        step_spring(gaze_y, gaze_vel_y, gaze_target_y, 8.5f, 0.78f, dt);
        step_spring(wiggle_x, wiggle_vel_x, 0.0f, 15.5f, 0.26f, dt);
        step_spring(wiggle_y, wiggle_vel_y, 0.0f, 15.5f, 0.26f, dt);
        step_spring(whip_x, whip_vel_x, 0.0f, 13.5f, 0.34f, dt);
        step_spring(whip_y, whip_vel_y, 0.0f, 13.5f, 0.34f, dt);

        // 5. Gemini glazed-gummy spark continuous motion & thinking wave
        float gem_speed_f = (state == AgentState::Streaming) ? (1.0f + smooth_tok_per_sec / 55.0f) : 1.0f;
        float target_gem_flow = (state == AgentState::Sleep) ? 0.22f
            : (state == AgentState::Idle) ? 0.85f
            : (state == AgentState::Thinking) ? 1.45f
            : (state == AgentState::Streaming) ? (2.2f * gem_speed_f)
            : (state == AgentState::Celebrate) ? 1.85f : 1.15f;
        smooth_damp_scalar(gemini_flow_rate, gemini_flow_acc, target_gem_flow, 4.0f, 2.0f, dt);
        gemini_flow_time += gemini_flow_rate * dt;

        float target_think_amp = (state == AgentState::Streaming) ? 0.145f
            : (state == AgentState::Thinking) ? 0.105f
            : (state == AgentState::Attention) ? 0.085f
            : (state == AgentState::Celebrate) ? 0.11f : 0.0f;
        smooth_damp_scalar(gemini_think_amp, gemini_think_amp_vel, target_think_amp, 4.5f, 2.4f, dt);
        float think_rate = (state == AgentState::Streaming) ? (4.8f + std::min(2.4f, smooth_tok_per_sec / 65.0f))
            : (state == AgentState::Thinking) ? 3.4f : 2.6f;
        gemini_think_phase += think_rate * dt;

        // Clockwise spin driven by token speed: <60 tok/s = slow CW, >60 tok/s = fast CW, smooth coast-to-upright
        constexpr float two_pi = PI * 2.0f;
        bool gemini_spin_active = !dragging_orbit && (state == AgentState::Thinking || state == AgentState::Streaming);
        if (gemini_spin_active) {
            gemini_cw_stopping = false;
            bool is_fast_cw = (state == AgentState::Streaming && tok_per_sec > 60.0f);
            float target_cw_vel = is_fast_cw
                ? (3.4f + std::min(1.8f, std::max(0.0f, smooth_tok_per_sec - 60.0f) / 100.0f))
                : 1.05f;
            smooth_damp_scalar(gemini_cw_vel, gemini_cw_acc, target_cw_vel, 3.6f, 1.8f, dt);
            gemini_cw_angle += gemini_cw_vel * dt;
            if (gemini_cw_angle >= two_pi) gemini_cw_angle = std::fmod(gemini_cw_angle, two_pi);
        } else if (!dragging_orbit) {
            if (!gemini_cw_stopping && (std::fabs(gemini_cw_angle) > 0.001f || std::fabs(gemini_cw_vel) > 0.001f)) {
                gemini_cw_stopping = true;
                gemini_cw_acc = 0.0f;
                float norm_a = std::fmod(gemini_cw_angle, two_pi);
                if (norm_a < 0.0f) norm_a += two_pi;
                gemini_cw_angle = norm_a;
                if (norm_a < 0.12f && gemini_cw_vel < 0.30f) {
                    gemini_cw_stop_target = 0.0f;
                } else {
                    float extra_turn = (two_pi - norm_a < gemini_cw_vel * 0.28f) ? two_pi : 0.0f;
                    gemini_cw_stop_target = two_pi + extra_turn;
                }
            }
            if (gemini_cw_stopping) {
                smooth_damp_angle(gemini_cw_angle, gemini_cw_vel, gemini_cw_stop_target, 3.2f, dt);
                if (std::fabs(gemini_cw_angle - gemini_cw_stop_target) < 0.001f && std::fabs(gemini_cw_vel) < 0.002f) {
                    gemini_cw_angle = 0.0f;
                    gemini_cw_vel = 0.0f;
                    gemini_cw_acc = 0.0f;
                    gemini_cw_stop_target = 0.0f;
                    gemini_cw_stopping = false;
                }
            }
        } else {
            gemini_cw_vel = 0.0f;
            gemini_cw_acc = 0.0f;
            gemini_cw_stopping = false;
        }

        float target_gem_spin_z = gemini_spin_active ? 0.0f
            : (state == AgentState::Error)
                ? (std::sin(time * 28.0f) * 0.12f * std::exp(-std::fabs(std::fmod(time - state_changed_at, 2.4f)) * 2.4f))
                : (std::sin(time * 0.65f) * 0.035f);
        step_spring(gemini_spin_z, gemini_spin_vel_z, target_gem_spin_z, 7.5f, 0.68f, dt);

        if (state == AgentState::Celebrate) {
            float cage = std::max(0.0f, time - state_changed_at);
            if (cage < 1.35f) {
                float u = cage / 1.35f;
                float s = u * u * (3.0f - 2.0f * u);
                gemini_celebrate_spin_y = s * two_pi;
                gemini_celebrate_vel_y = 0.0f;
            } else {
                smooth_damp_angle(gemini_celebrate_spin_y, gemini_celebrate_vel_y, 0.0f, 7.0f, dt);
            }
        } else {
            smooth_damp_angle(gemini_celebrate_spin_y, gemini_celebrate_vel_y, 0.0f, 6.5f, dt);
        }

        // 6. Subagent orbiters: rocket gravity-turn launch -> orbit -> spiral orbital decay + host bounce
        step_orbiters(dt);
    }

    /// Computes instanced subagent orbiters (rocket launch -> randomized 3D orbit -> spiral deorbit)
    void compute_orbiters(
        float aspect, float pet_center_y,
        std::vector<OrbiterInstance>& back_out,
        std::vector<OrbiterInstance>& front_out
    ) const {
        back_out.clear();
        front_out.clear();
        constexpr float launch_dur = 0.72f;
        constexpr float deorbit_dur = 0.78f;
        float morph = eased_pixel_morph();

        for (int i = 0; i < 10; ++i) {
            const OrbiterSlot& s = orbiter_slots[i];
            if (s.phase == OrbiterPhase::Inactive) continue;
            if (s.phase == OrbiterPhase::Spawning && s.delay > 0.0f) continue;

            OrbiterProj proj{};
            float size_factor = 1.0f;
            float fade_factor = 1.0f;

            if (s.phase == OrbiterPhase::Spawning) {
                float u = clampf(s.t, 0.0f, 1.0f);
                float climb_ease = 1.0f - std::pow(1.0f - u, 2.35f);
                float r_scale = 0.14f + 0.86f * climb_ease;
                float dr_per_sec = s.orbit_r * 0.86f * 2.35f * std::pow(std::max(1.0f - u, 0.001f), 1.35f) / launch_dur;
                float turn_ease = std::min(1.0f, u / 0.85f);
                float turn_smooth = turn_ease * turn_ease * (3.0f - 2.0f * turn_ease);
                float dtheta = orbiter_inst_speed(s) * (0.34f + 0.66f * turn_smooth);
                proj = orbiter_project(s, r_scale, dr_per_sec, dtheta);
                size_factor = (0.48f + 0.52f * std::min(1.0f, u / 0.45f)) * s.size_scale;
                fade_factor = std::min(1.0f, u / 0.24f);
            } else if (s.phase == OrbiterPhase::Orbiting) {
                proj = orbiter_project(s, 1.0f, 0.0f, orbiter_inst_speed(s));
                size_factor = s.size_scale;
                fade_factor = 1.0f;
            } else { // Returning
                if (s.delay > 0.0f) {
                    proj = orbiter_project(s, s.ret_start_r_scale, 0.0f, orbiter_inst_speed(s));
                    size_factor = s.size_scale;
                    fade_factor = 1.0f;
                } else {
                    float u = clampf(s.t, 0.0f, 1.0f);
                    float decay = std::pow(u, 2.05f);
                    float r_scale = std::max(0.0f, s.ret_start_r_scale * (1.0f - decay));
                    float dr_per_sec = -s.orbit_r * s.ret_start_r_scale * 2.05f * std::pow(std::max(u, 0.001f), 1.05f) / deorbit_dur;
                    float dtheta = orbiter_inst_speed(s) * (1.0f + 1.95f * u * u);
                    proj = orbiter_project(s, r_scale, dr_per_sec, dtheta);
                    float merge_t = std::max(0.0f, (u - 0.68f) / 0.32f);
                    size_factor = (1.0f - 0.55f * merge_t * merge_t) * s.size_scale;
                    fade_factor = 1.0f - merge_t * merge_t;
                }
            }

            float depth_norm = clampf(proj.z / std::max(0.25f, s.orbit_r), -1.0f, 1.0f);
            float persp = 2.6f / (2.6f - depth_norm * 0.72f);
            bool front = proj.z >= 0.0f;
            float base_alpha = front ? (0.90f + 0.10f * std::max(0.0f, depth_norm))
                                     : (0.42f + 0.36f * (1.0f + depth_norm));

            OrbiterInstance inst{};
            inst.pos_size[0] = proj.x * persp;
            inst.pos_size[1] = proj.y * persp;
            inst.pos_size[2] = 0.094f * persp * size_factor;
            inst.pos_size[3] = base_alpha * clampf(fade_factor, 0.0f, 1.0f);
            inst.vel_pad[0] = proj.vx * persp;
            inst.vel_pad[1] = proj.vy * persp;
            inst.vel_pad[2] = pet_center_y;
            inst.vel_pad[3] = aspect;
            inst.color_pad[0] = SUBAGENT_COLORS[i][0];
            inst.color_pad[1] = SUBAGENT_COLORS[i][1];
            inst.color_pad[2] = SUBAGENT_COLORS[i][2];
            inst.color_pad[3] = morph;
            if (front) front_out.push_back(inst);
            else back_out.push_back(inst);
        }
    }

    FrameDrawPlan build_frame_uniforms(
        float aspect, float pet_center_y, bool depth_zero_to_one,
        AmbientUniforms& amb_u, PetUniforms& pet_u, PixelUniforms* pix_u_out = nullptr
    ) const {
        bool static_idle = can_zero_draw_sleep();
        float morph = eased_pixel_morph();
        float flat = smoothstep(0.0f, 0.62f, morph);
        float z_scale = 1.0f - 0.95f * flat;
        float xy_pop = 1.0f + 0.08f * std::sin(morph * PI);
        float pat_age = time - pat_time;
        float pat_hop = (pat_age >= 0.0f && pat_age < 0.65f)
            ? std::fabs(std::sin(pat_age * PI / 0.325f)) * std::exp(-pat_age * 3.5f) * 0.16f : 0.0f;
        float pat_wiggle = (pat_age >= 0.0f && pat_age < 0.65f)
            ? std::sin(pat_age * 20.0f) * std::exp(-pat_age * 4.5f) * 0.18f : 0.0f;
        float bob = static_idle ? 0.0f : anim_bob;
        float dark_f = dark ? 1.0f : 0.0f;
        float growth = growth_stage / 3.0f;
        float tint[3]; float tint_mix = 0.0f;
        state_tint(tint, tint_mix);

        PetSwitchVisuals sw = pet_switch_visuals();
        PetId draw_pet = rendered_pet;
        float sw_presence = sw.show_orb_only ? 0.42f : (1.0f - sw.ball_amt * 0.58f);
        float sw_shadow_lift = (1.0f - sw_presence) * 0.60f;

        amb_u = {};
        amb_u.a0[0] = time;
        amb_u.a0[1] = dark_f;
        amb_u.a0[2] = (bob + pat_hop) * 3.2f + sw_shadow_lift;
        amb_u.a0[3] = pet_center_y;
        amb_u.a1[0] = (state == AgentState::Attention) ? 1.0f : 0.0f;
        amb_u.a1[1] = 0.0f;
        amb_u.a1[2] = 0.0f;
        amb_u.a1[3] = pat_age;
        amb_u.a2[0] = aspect;
        amb_u.a2[1] = morph;

        if (pix_u_out) {
            PixelUniforms pu{};
            float pet_id_f = 0.0f;
            switch (draw_pet) {
                case PetId::Prism: pet_id_f = 0.0f; break;
                case PetId::Ferro: pet_id_f = 1.0f; break;
                case PetId::Mobius: pet_id_f = 2.0f; break;
                case PetId::Gemini: pet_id_f = 3.0f; break;
                default: pet_id_f = 0.0f; break;
            }
            float state_id_f = 0.0f;
            switch (state) {
                case AgentState::Idle: state_id_f = 0.0f; break;
                case AgentState::Thinking: state_id_f = 1.0f; break;
                case AgentState::Streaming: state_id_f = 2.0f; break;
                case AgentState::Attention: state_id_f = 3.0f; break;
                case AgentState::Celebrate: state_id_f = 4.0f; break;
                case AgentState::Error: state_id_f = 5.0f; break;
                case AgentState::Sleep: state_id_f = 6.0f; break;
            }
            pu.q0[0] = time; pu.q0[1] = pet_id_f; pu.q0[2] = dark_f; pu.q0[3] = pet_center_y;
            pu.q1[0] = aspect; pu.q1[1] = morph; pu.q1[2] = morph_dir; pu.q1[3] = (angle_preset == AnglePreset::Gemini) ? 1.0f : 0.0f;
            pu.q2[0] = bob + pat_hop; pu.q2[1] = state_id_f; pu.q2[2] = pat_age; pu.q2[3] = tint_mix;
            pu.q3[0] = gemini_cw_angle; pu.q3[1] = gemini_flow_time; pu.q3[2] = gemini_think_amp; pu.q3[3] = switch_active ? switch_t : 0.0f;
            *pix_u_out = pu;
        }

        pet_u = {};
        float p4[4] = {wiggle_x, wiggle_y, whip_x, whip_y};
        float p5[4] = {gaze_x, gaze_y, gemini_think_phase, gemini_think_amp};

        if (sw.show_orb_only) {
            auto prj = mat4_perspective(28.0f * PI / 180.0f, aspect, 0.5f, 20.0f, depth_zero_to_one);
            std::memcpy(pet_u.proj, prj.data(), sizeof(pet_u.proj));
            pet_u.model[0] = pet_u.model[5] = pet_u.model[10] = pet_u.model[15] = 1.0f;
            pet_u.norm_c0[0] = 1.0f; pet_u.norm_c0[3] = morph;
            pet_u.norm_c1[1] = 1.0f; pet_u.norm_c1[3] = 1.0f;
            pet_u.norm_c2[2] = 1.0f; pet_u.norm_c2[3] = sw.orb_scale * xy_pop;
            pet_u.p0[0] = time; pet_u.p0[1] = 0.008f; pet_u.p0[2] = 1.0f; pet_u.p0[3] = dark_f;
            pet_u.p2[0] = tint[0]; pet_u.p2[1] = tint[1]; pet_u.p2[2] = tint[2]; pet_u.p2[3] = tint_mix * 0.5f;
            pet_u.p3[0] = (bob + pat_hop) * 0.55f; pet_u.p3[1] = pet_center_y; pet_u.p3[2] = aspect; pet_u.p3[3] = growth;
            std::memcpy(pet_u.p5, p5, sizeof(p5));
            return {PetId::Ferro, true};
        }

        float ba = sw.ball_amt;
        std::memcpy(pet_u.p4, p4, sizeof(p4));
        std::memcpy(pet_u.p5, p5, sizeof(p5));

        if (draw_pet == PetId::Prism) {
            float gaze_rx = dragging_orbit ? 0.0f : (-gaze_y * 0.22f);
            float gaze_ry = dragging_orbit ? 0.0f : (gaze_x * 0.28f);
            float rx = rot_x + gaze_rx + ((dragging_orbit || auto_orbit) ? 0.0f : prism_off_rx);
            float ry = rot_y + gaze_ry + ((dragging_orbit || auto_orbit) ? 0.0f : prism_spin_y);
            float rz = pat_wiggle + ((dragging_orbit || auto_orbit) ? 0.0f : prism_off_rz);
            float tx = (dragging_orbit || auto_orbit) ? 0.0f : prism_tx * (1.0f - ba);
            if (flat > 0.001f) {
                float can_rx = (angle_preset == AnglePreset::Gemini) ? 0.0f : -PI * 0.5f;
                float can_ry = (angle_preset == AnglePreset::Gemini) ? 0.0f : PI * 0.25f;
                rx += (can_rx - rx) * flat;
                ry += (can_ry - ry) * flat;
                rz *= (1.0f - flat);
            }
            float ty = (bob + pat_hop) * 0.7f + prism_ty_extra * (1.0f - ba);
            auto tr = build_turntable_mat(rx, ry, rz, tx, ty, -11.4f, 0.84f * xy_pop * sw.pet_scale, z_scale);
            auto prj = mat4_perspective(12.0f * PI / 180.0f, aspect, 1.0f, 30.0f, depth_zero_to_one);
            std::memcpy(pet_u.proj, prj.data(), sizeof(pet_u.proj));
            std::memcpy(pet_u.model, tr.model.data(), sizeof(pet_u.model));
            std::memcpy(pet_u.norm_c0, tr.norm_c0, 16);
            std::memcpy(pet_u.norm_c1, tr.norm_c1, 16);
            std::memcpy(pet_u.norm_c2, tr.norm_c2, 16);
            pet_u.norm_c0[3] = morph;
            pet_u.norm_c1[3] = ba;
            pet_u.norm_c2[3] = 0.350f;
            float top_mix = smoothstep(0.78f, 0.95f, tr.top_align);
            pet_u.p0[0] = top_mix; pet_u.p0[1] = prism_flow_phase; pet_u.p0[2] = prism_glow; pet_u.p0[3] = dark_f;
            pet_u.p1[0] = growth;
            pet_u.p2[0] = tint[0]; pet_u.p2[1] = tint[1]; pet_u.p2[2] = tint[2]; pet_u.p2[3] = tint_mix;
            pet_u.p3[0] = time; pet_u.p3[1] = pet_center_y; pet_u.p3[2] = aspect;
        } else if (draw_pet == PetId::Ferro) {
            float squish = (pat_age >= 0.0f && pat_age < 0.75f) ? std::sin(pat_age * 17.0f) * std::exp(-pat_age * 4.5f) : 0.0f;
            float ferro_scale = (1.0f + (0.472f - 1.0f) * ba) * sw.pet_scale;
            float ferro_amp_now = ferro_amp * (1.0f - ba * 0.88f) + 0.008f * ba;
            auto prj = mat4_perspective(28.0f * PI / 180.0f, aspect, 0.5f, 20.0f, depth_zero_to_one);
            std::memcpy(pet_u.proj, prj.data(), sizeof(pet_u.proj));
            pet_u.model[0] = pet_u.model[5] = pet_u.model[10] = pet_u.model[15] = 1.0f;
            pet_u.norm_c0[0] = 1.0f; pet_u.norm_c0[3] = morph;
            pet_u.norm_c1[1] = 1.0f; pet_u.norm_c1[3] = ba;
            pet_u.norm_c2[2] = 1.0f; pet_u.norm_c2[3] = ferro_scale;
            pet_u.p0[0] = ferro_phase; pet_u.p0[1] = ferro_amp_now; pet_u.p0[2] = 1.0f; pet_u.p0[3] = dark_f;
            pet_u.p1[0] = ferro_split * (1.0f - ba);
            pet_u.p1[1] = squish * (1.0f - ba);
            pet_u.p1[2] = rot_y + ferro_spin_y + gaze_x * 0.35f;
            pet_u.p1[3] = (rot_x + 1.16f) * 0.6f - gaze_y * 0.25f;
            pet_u.p2[0] = tint[0]; pet_u.p2[1] = tint[1]; pet_u.p2[2] = tint[2]; pet_u.p2[3] = tint_mix;
            pet_u.p3[0] = (bob + pat_hop) * 0.55f; pet_u.p3[1] = pet_center_y; pet_u.p3[2] = aspect; pet_u.p3[3] = growth;
        } else if (draw_pet == PetId::Mobius) {
            float rx = rot_x + 0.55f - (dragging_orbit ? 0.0f : gaze_y * 0.20f);
            float ry = rot_y + mobius_spin_y + (dragging_orbit ? 0.0f : gaze_x * 0.26f);
            float rz = mobius_rz;
            if (flat > 0.001f) {
                rx += (-0.61f - rx) * flat;
                rz *= (1.0f - flat);
            }
            auto tr = build_turntable_mat(rx, ry, rz, 0.0f, (bob + pat_hop) * 0.55f, -5.8f, 0.76f * xy_pop * sw.pet_scale, z_scale);
            auto prj = mat4_perspective(24.0f * PI / 180.0f, aspect, 0.5f, 25.0f, depth_zero_to_one);
            std::memcpy(pet_u.proj, prj.data(), sizeof(pet_u.proj));
            std::memcpy(pet_u.model, tr.model.data(), sizeof(pet_u.model));
            std::memcpy(pet_u.norm_c0, tr.norm_c0, 16);
            std::memcpy(pet_u.norm_c1, tr.norm_c1, 16);
            std::memcpy(pet_u.norm_c2, tr.norm_c2, 16);
            pet_u.norm_c0[3] = morph;
            pet_u.norm_c1[3] = ba;
            pet_u.norm_c2[3] = 0.397f;
            pet_u.p0[1] = mobius_pulse_phase; pet_u.p0[3] = dark_f;
            pet_u.p1[0] = growth; pet_u.p1[1] = mobius_attention;
            pet_u.p1[2] = 1.0f; pet_u.p1[3] = mobius_pulse_boost;
            pet_u.p2[0] = tint[0]; pet_u.p2[1] = tint[1]; pet_u.p2[2] = tint[2]; pet_u.p2[3] = tint_mix;
            pet_u.p3[0] = time; pet_u.p3[1] = pet_center_y; pet_u.p3[2] = aspect;
        } else if (draw_pet == PetId::Gemini) {
            float user_off_x = rot_x + 1.16f;
            float user_off_y = rot_y - 0.44f;
            float gaze_pitch = dragging_orbit ? 0.0f : (-gaze_y * 0.34f);
            float gaze_yaw = dragging_orbit ? 0.0f : (gaze_x * 0.38f);
            float rx = user_off_x + gaze_pitch;
            float ry = user_off_y + gaze_yaw + (dragging_orbit ? 0.0f : gemini_celebrate_spin_y);
            float base_rz = pat_wiggle * 0.8f + (dragging_orbit ? 0.0f : gemini_spin_z);
            float cw_spin_rz = dragging_orbit ? 0.0f : -gemini_cw_angle;
            float rz = base_rz * (1.0f - flat) + cw_spin_rz;
            if (flat > 0.001f) {
                rx *= (1.0f - flat);
                ry *= (1.0f - flat);
            }
            float ty = (bob + pat_hop) * 0.65f;
            auto tr = build_turntable_mat(rx, ry, rz, 0.0f, ty, -11.4f, 0.64f * xy_pop * sw.pet_scale, z_scale);
            auto prj = mat4_perspective(12.0f * PI / 180.0f, aspect, 1.0f, 30.0f, depth_zero_to_one);
            float glow_boost = (state == AgentState::Streaming) ? 0.85f
                : (state == AgentState::Celebrate) ? 1.05f : 0.25f;
            std::memcpy(pet_u.proj, prj.data(), sizeof(pet_u.proj));
            std::memcpy(pet_u.model, tr.model.data(), sizeof(pet_u.model));
            std::memcpy(pet_u.norm_c0, tr.norm_c0, 16);
            std::memcpy(pet_u.norm_c1, tr.norm_c1, 16);
            std::memcpy(pet_u.norm_c2, tr.norm_c2, 16);
            pet_u.norm_c0[3] = morph;
            pet_u.norm_c1[3] = ba;
            pet_u.norm_c2[3] = 0.459f;
            pet_u.p0[0] = 1.0f; pet_u.p0[1] = gemini_flow_time; pet_u.p0[2] = glow_boost; pet_u.p0[3] = dark_f;
            pet_u.p1[0] = growth;
            pet_u.p2[0] = tint[0]; pet_u.p2[1] = tint[1]; pet_u.p2[2] = tint[2]; pet_u.p2[3] = tint_mix;
            pet_u.p3[0] = time; pet_u.p3[1] = pet_center_y; pet_u.p3[2] = aspect;
        }
        return {draw_pet, false};
    }

    std::array<std::string, 4> custom_sprite_paths{};
    bool custom_sprite_dirty = false;

    void build_sprite_uniforms(float aspect, float pet_center_y, int cols, int rows, SpriteUniforms& u) const {
        float pat_age = time - pat_time;
        float tint[3]; float tint_mix = 0.0f;
        state_tint(tint, tint_mix);
        auto sw = pet_switch_visuals();

        float col = 0.0f, row = 0.0f;
        if (cols >= 4 && rows >= 2) {
            if (pat_age >= 0.0f && pat_age < 1.15f) {
                col = 1.0f; row = 0.0f;
            } else {
                switch (state) {
                    case AgentState::Idle: {
                        float bp = std::fmod(time, 3.8f);
                        col = (bp > 3.64f) ? 1.0f : 0.0f;
                        row = 0.0f;
                        break;
                    }
                    case AgentState::Thinking:  col = 2.0f; row = 0.0f; break;
                    case AgentState::Streaming: col = 3.0f; row = 0.0f; break;
                    case AgentState::Attention: col = 0.0f; row = 1.0f; break;
                    case AgentState::Celebrate: col = 1.0f; row = 1.0f; break;
                    case AgentState::Error:     col = 2.0f; row = 1.0f; break;
                    case AgentState::Sleep:     col = 3.0f; row = 1.0f; break;
                }
            }
        }

        float sx = 1.0f, sy = 1.0f, tilt = 0.0f, off_x = 0.0f, off_y = 0.0f, glow = 0.0f;
        switch (state) {
            case AgentState::Idle: {
                float br = std::sin(time * 2.4f);
                sy = 1.0f + 0.024f * br;
                sx = 1.0f - 0.015f * br;
                off_y = 0.014f * std::sin(time * 2.1f);
                tilt = gaze_x * 0.08f;
                break;
            }
            case AgentState::Thinking: {
                float br = std::sin(time * 2.8f);
                sy = 1.0f + 0.022f * br;
                sx = 1.0f - 0.014f * br;
                tilt = std::sin(time * 2.5f) * 0.095f + gaze_x * 0.04f;
                off_y = 0.012f * std::sin(time * 2.5f);
                glow = 0.22f;
                break;
            }
            case AgentState::Streaming: {
                float spd = clampf(smooth_tok_per_sec / 64.0f, 0.8f, 1.5f);
                float bounce = std::fabs(std::sin(time * 7.2f * spd));
                off_y = 0.042f * bounce;
                sy = 0.96f + 0.072f * bounce;
                sx = 1.04f - 0.048f * bounce;
                tilt = std::sin(time * 7.2f * spd) * 0.055f;
                glow = 0.55f;
                break;
            }
            case AgentState::Attention: {
                float w = std::max(0.0f, std::sin(time * 4.4f));
                float hop = w * w;
                off_y = 0.052f * hop;
                sy = 0.97f + 0.065f * hop;
                sx = 1.03f - 0.042f * hop;
                tilt = std::sin(time * 4.4f) * 0.075f;
                glow = 0.48f;
                break;
            }
            case AgentState::Celebrate: {
                float bounce = std::fabs(std::sin(time * 6.2f));
                off_y = 0.082f * bounce;
                sy = 0.94f + 0.115f * bounce;
                sx = 1.06f - 0.075f * bounce;
                tilt = std::sin(time * 6.2f) * 0.11f;
                glow = 0.72f;
                break;
            }
            case AgentState::Error: {
                float burst = std::exp(-std::fmod(time, 2.2f) * 2.6f);
                off_x = std::sin(time * 38.0f) * 0.020f * burst;
                sy = 0.97f + 0.015f * std::sin(time * 3.0f);
                sx = 1.02f - 0.010f * std::sin(time * 3.0f);
                tilt = std::sin(time * 24.0f) * 0.04f * burst;
                glow = 0.35f;
                break;
            }
            case AgentState::Sleep: {
                float br = std::sin(time * 1.15f);
                sy = 1.0f + 0.032f * br;
                sx = 1.0f - 0.020f * br;
                off_y = -0.025f;
                break;
            }
        }
        if (pat_age >= 0.0f && pat_age < 0.75f) {
            float jelly = std::sin(pat_age * 22.0f) * std::exp(-pat_age * 5.0f);
            sy *= (1.0f + 0.14f * jelly);
            sx *= (1.0f - 0.11f * jelly);
            off_y += std::max(0.0f, std::sin(pat_age * 8.0f)) * std::exp(-pat_age * 4.0f) * 0.065f;
            glow = std::max(glow, 0.50f * std::exp(-pat_age * 2.5f));
        }

        float sw_scale = switch_active ? std::max(0.15f, (1.0f - sw.ball_amt * 0.72f) * sw.pet_scale) : 1.0f;
        float sw_alpha = switch_active ? clampf(1.0f - sw.ball_amt * 0.95f, 0.0f, 1.0f) : 1.0f;
        sx *= sw_scale;
        sy *= sw_scale;

        u.s0[0] = time; u.s0[1] = aspect; u.s0[2] = pet_center_y; u.s0[3] = sw_alpha;
        u.s1[0] = col;  u.s1[1] = row;    u.s1[2] = static_cast<float>(std::max(1, cols)); u.s1[3] = static_cast<float>(std::max(1, rows));
        u.s2[0] = sx;   u.s2[1] = sy;     u.s2[2] = tilt; u.s2[3] = off_y;
        u.s3[0] = off_x; u.s3[1] = 0.0f;  u.s3[2] = dark ? 1.0f : 0.0f; u.s3[3] = glow;
        u.s4[0] = tint[0]; u.s4[1] = tint[1]; u.s4[2] = tint[2]; u.s4[3] = tint_mix;
    }
};

/// Minimal zero-dependency NDJSON parser for canonical Antigravity Pet IPC commands
/// Lexer-aware key lookup: skips string contents and nested structures so `"bubble":"\"state\":\"error\""` never hijacks keys.
inline void json_append_utf8(std::string& out, uint32_t cp) {
    if (cp <= 0x7Fu) {
        out.push_back(static_cast<char>(cp));
    } else if (cp <= 0x7FFu) {
        out.push_back(static_cast<char>(0xC0u | (cp >> 6)));
        out.push_back(static_cast<char>(0x80u | (cp & 0x3Fu)));
    } else if (cp <= 0xFFFFu) {
        out.push_back(static_cast<char>(0xE0u | (cp >> 12)));
        out.push_back(static_cast<char>(0x80u | ((cp >> 6) & 0x3Fu)));
        out.push_back(static_cast<char>(0x80u | (cp & 0x3Fu)));
    } else if (cp <= 0x10FFFFu) {
        out.push_back(static_cast<char>(0xF0u | (cp >> 18)));
        out.push_back(static_cast<char>(0x80u | ((cp >> 12) & 0x3Fu)));
        out.push_back(static_cast<char>(0x80u | ((cp >> 6) & 0x3Fu)));
        out.push_back(static_cast<char>(0x80u | (cp & 0x3Fu)));
    }
}

inline int json_hex_val(char c) {
    if (c >= '0' && c <= '9') return c - '0';
    if (c >= 'a' && c <= 'f') return c - 'a' + 10;
    if (c >= 'A' && c <= 'F') return c - 'A' + 10;
    return -1;
}

inline bool json_parse_hex4(const std::string& line, size_t pos, uint32_t& out) {
    if (pos + 4 > line.size()) return false;
    uint32_t v = 0;
    for (size_t k = 0; k < 4; ++k) {
        int h = json_hex_val(line[pos + k]);
        if (h < 0) return false;
        v = (v << 4) | static_cast<uint32_t>(h);
    }
    out = v;
    return true;
}

inline bool json_decode_string_at(const std::string& line, size_t quote_pos, std::string& out, size_t& next_pos) {
    if (quote_pos >= line.size() || line[quote_pos] != '"') return false;
    out.clear();
    for (size_t i = quote_pos + 1; i < line.size(); ++i) {
        char c = line[i];
        if (c == '\\') {
            if (i + 1 >= line.size()) return false;
            char esc = line[++i];
            switch (esc) {
                case '"':  out.push_back('"'); break;
                case '\\': out.push_back('\\'); break;
                case '/':  out.push_back('/'); break;
                case 'b':  out.push_back('\b'); break;
                case 'f':  out.push_back('\f'); break;
                case 'n':  out.push_back('\n'); break;
                case 'r':  out.push_back('\r'); break;
                case 't':  out.push_back('\t'); break;
                case 'u': {
                    uint32_t cp = 0;
                    if (!json_parse_hex4(line, i + 1, cp)) return false;
                    i += 4;
                    if (cp >= 0xD800u && cp <= 0xDBFFu && i + 6 < line.size() && line[i + 1] == '\\' && line[i + 2] == 'u') {
                        uint32_t lo = 0;
                        if (json_parse_hex4(line, i + 3, lo) && lo >= 0xDC00u && lo <= 0xDFFFu) {
                            cp = 0x10000u + (((cp - 0xD800u) << 10) | (lo - 0xDC00u));
                            i += 6;
                        }
                    }
                    json_append_utf8(out, cp);
                    break;
                }
                default:
                    out.push_back(esc);
                    break;
            }
            continue;
        }
        if (c == '"') {
            next_pos = i + 1;
            return true;
        }
        out.push_back(c);
    }
    return false;
}

inline size_t json_find_top_level_value(const std::string& line, const char* key) {
    auto skip_ws = [&](size_t& idx) {
        while (idx < line.size() && (line[idx] == ' ' || line[idx] == '\t' || line[idx] == '\r' || line[idx] == '\n')) ++idx;
    };
    size_t i = 0;
    skip_ws(i);
    if (i >= line.size() || line[i] != '{') return std::string::npos;
    ++i;
    while (i < line.size()) {
        skip_ws(i);
        if (i >= line.size() || line[i] == '}') return std::string::npos;
        if (line[i] == ',') { ++i; continue; }
        if (line[i] != '"') return std::string::npos;
        std::string cur_key;
        size_t after_key = 0;
        if (!json_decode_string_at(line, i, cur_key, after_key)) return std::string::npos;
        i = after_key;
        skip_ws(i);
        if (i >= line.size() || line[i] != ':') return std::string::npos;
        ++i;
        skip_ws(i);
        if (i >= line.size()) return std::string::npos;
        if (cur_key == key) return i;
        // Skip current value cleanly
        if (line[i] == '"') {
            std::string dummy;
            size_t after_val = 0;
            if (!json_decode_string_at(line, i, dummy, after_val)) return std::string::npos;
            i = after_val;
        } else if (line[i] == '{' || line[i] == '[') {
            int depth = 0;
            bool in_str = false;
            while (i < line.size()) {
                char ch = line[i++];
                if (in_str) {
                    if (ch == '\\' && i < line.size()) { ++i; continue; }
                    if (ch == '"') in_str = false;
                } else {
                    if (ch == '"') in_str = true;
                    else if (ch == '{' || ch == '[') ++depth;
                    else if (ch == '}' || ch == ']') { if (--depth == 0) break; }
                }
            }
        } else {
            while (i < line.size() && line[i] != ',' && line[i] != '}') ++i;
        }
    }
    return std::string::npos;
}

inline std::optional<std::string> json_extract_string(const std::string& line, const char* key) {
    size_t pos = json_find_top_level_value(line, key);
    if (pos == std::string::npos || pos >= line.size() || line[pos] != '"') return std::nullopt;
    std::string out;
    size_t next_pos = 0;
    if (!json_decode_string_at(line, pos, out, next_pos)) return std::nullopt;
    return out;
}

inline std::optional<double> json_extract_number(const std::string& line, const char* key) {
    size_t pos = json_find_top_level_value(line, key);
    if (pos == std::string::npos || pos >= line.size()) return std::nullopt;
    char* end = nullptr;
    double v = std::strtod(line.c_str() + pos, &end);
    if (end == line.c_str() + pos) return std::nullopt;
    return v;
}

inline std::optional<bool> json_extract_bool(const std::string& line, const char* key) {
    size_t pos = json_find_top_level_value(line, key);
    if (pos == std::string::npos || pos >= line.size()) return std::nullopt;
    if (line.compare(pos, 4, "true") == 0) return true;
    if (line.compare(pos, 5, "false") == 0) return false;
    return std::nullopt;
}

/// Apply one NDJSON line to state; returns false if "quit" was received.
inline bool apply_ipc_line(PetAppState& st, const std::string& line, PowerTier (*detect_power_fn)() = nullptr) {
    auto cmd = json_extract_string(line, "cmd");
    if (!cmd) return true;
    if (*cmd == "quit") return false;
    if (*cmd == "set_dev_mode") {
        if (auto en = json_extract_bool(line, "enabled")) {
            st.dev_mode = *en;
            if (!st.dev_mode && is_dev_pet(st.pet)) {
                st.switch_to_pet(PetId::Prism, false);
                st.show_temp_bubble(pet_display_name(PetId::Prism, st.locale), 1.4f);
            }
        }
    } else if (*cmd == "set_pet") {
        if (auto p = json_extract_string(line, "pet")) {
            if (auto parsed = parse_pet_id(*p)) {
                PetId next = (!st.dev_mode && is_dev_pet(*parsed)) ? PetId::Prism : *parsed;
                if (st.pet != next) {
                    st.switch_to_pet(next, false);
                    st.show_temp_bubble(pet_display_name(next, st.locale), 1.4f);
                }
            }
        }
    } else if (*cmd == "set_state") {
        if (auto s = json_extract_string(line, "state")) {
            if (auto next = parse_agent_state(*s)) {
                auto bub = json_extract_string(line, "bubble");
                st.set_state(*next, bub.value_or(""));
            }
        }
    } else if (*cmd == "set_subagents") {
        if (auto n = json_extract_number(line, "count")) st.subagents = std::clamp(static_cast<int>(*n), 0, 10);
    } else if (*cmd == "set_tok_per_sec") {
        if (auto v = json_extract_number(line, "tok_per_sec")) st.tok_per_sec = clampf(static_cast<float>(*v), 5.0f, 200.0f);
    } else if (*cmd == "set_power") {
        if (auto t = json_extract_string(line, "tier")) {
            if (*t == "auto") {
                st.power_manual = false;
                if (detect_power_fn) {
                    st.power_tier = detect_power_fn();
                }
                std::printf("{\"event\":\"power_changed\",\"tier\":\"%s\",\"mode\":\"auto\"}\n",
                    st.power_tier == PowerTier::Ac ? "ac" : "battery");
                std::fflush(stdout);
            } else if (*t == "ac" || *t == "battery") {
                st.power_manual = true;
                st.power_tier = (*t == "ac") ? PowerTier::Ac : PowerTier::Battery;
                std::printf("{\"event\":\"power_changed\",\"tier\":\"%s\",\"mode\":\"%s\"}\n",
                    st.power_tier == PowerTier::Ac ? "ac" : "battery",
                    st.power_tier == PowerTier::Ac ? "ac" : "battery");
                std::fflush(stdout);
            }
        }
    } else if (*cmd == "set_locale") {
        if (auto l = json_extract_string(line, "locale")) {
            PetLocale next = parse_locale(*l);
            if (next != st.locale) {
                st.locale = next;
                st.temp_bubble_text.clear();
                st.temp_bubble_exp = -1.0f;
            }
        }
    } else if (*cmd == "set_view") {
        if (auto g = json_extract_bool(line, "gemini")) {
            st.gemini_view = *g;
            if (st.pet == PetId::Prism && st.power_tier != PowerTier::Battery) {
                AnglePreset resolved = *g ? AnglePreset::Gemini : AnglePreset::Paws;
                if (resolved != st.angle_preset) {
                    st.set_angle_preset(resolved);
                    if (!is_persistent_bubble(st.state)) {
                        st.show_temp_bubble(angle_bubble(resolved, st.locale), 1.6f);
                    }
                }
            }
        }
    } else if (*cmd == "set_dark") {
        if (auto d = json_extract_bool(line, "dark")) st.dark = *d;
    } else if (*cmd == "set_custom_sprite") {
        if (auto p_raw = json_extract_string(line, "pet")) {
            if (auto p = parse_pet_id(*p_raw)) {
                int idx = sprite_pet_index(*p);
                if (idx >= 0) {
                    st.custom_sprite_paths[idx] = json_extract_string(line, "path").value_or("");
                    st.custom_sprite_dirty = true;
                }
            }
        }
    } else if (*cmd == "pat") {
        float nx = static_cast<float>(json_extract_number(line, "nx").value_or(0.0));
        float ny = static_cast<float>(json_extract_number(line, "ny").value_or(0.0));
        st.trigger_pat(nx, ny, true);
    }
    return true;
}

} // namespace agpet
