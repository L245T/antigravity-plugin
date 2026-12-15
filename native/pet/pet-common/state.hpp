#pragma once
#include "geometry.hpp"
#include <cstdio>
#include <cstdlib>
#include <cstring>
#include <optional>
#include <string>
#include <vector>

namespace agpet {

enum class PetId { Prism, Ferro, Mobius };
enum class AgentState { Idle, Thinking, Streaming, Attention, Celebrate, Error, Sleep };
enum class PowerTier { Battery, Ac };
enum class AnglePreset { Paws, Gemini };
enum class BubbleTone { Normal, Attention, Celebrate, Error };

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

struct alignas(16) OrbiterInstance {
    float pos_size[4];  // (x, y, size, alpha)
    float vel_pad[4];   // (vx, vy, pet_center_y, aspect)
    float color_pad[4]; // (r, g, b, 0)
};

struct alignas(16) PetUniforms {
    float proj[16];
    float model[16];
    float norm_c0[4];
    float norm_c1[4];
    float norm_c2[4];
    float p0[4];
    float p1[4];
    float p2[4];
    float p3[4];
};

struct alignas(16) AmbientUniforms {
    float a0[4]; // (time, dark, hover_lift, pet_center_y)
    float a1[4]; // (attention_active, 0, 0, pat_age)
    float a2[4]; // (aspect, pixel_morph, 0, 0)
};

struct alignas(16) PixelUniforms {
    float q0[4]; // (time, pet_id [0=prism,1=ferro,2=mobius], dark, pet_center_y)
    float q1[4]; // (aspect, pixel_morph_eased, morph_dir, gemini_mode)
    float q2[4]; // (bob_y, state_id [0..6], pat_age, error_tint_mix)
};

inline const char* pet_id_str(PetId p) {
    switch (p) {
        case PetId::Prism: return "prism";
        case PetId::Ferro: return "ferro";
        case PetId::Mobius: return "mobius";
    }
    return "prism";
}

inline const char* pet_display_name(PetId p) {
    switch (p) {
        case PetId::Prism: return "星拱灵";
        case PetId::Ferro: return "流光灵珠";
        case PetId::Mobius: return "莫比乌斯环";
    }
    return "星拱灵";
}

inline PetId next_pet(PetId p) {
    switch (p) {
        case PetId::Prism: return PetId::Ferro;
        case PetId::Ferro: return PetId::Mobius;
        case PetId::Mobius: return PetId::Prism;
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

inline const char* default_bubble(AgentState s) {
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

struct PetAppState {
    PetId pet = PetId::Prism;
    AgentState state = AgentState::Idle;
    PowerTier power_tier = PowerTier::Battery;
    bool power_manual = false;
    bool dark = false;
    float tok_per_sec = 64.0f;
    float smooth_tok_per_sec = 64.0f;
    int subagents = 0;
    float growth_stage = 1.0f;
    AnglePreset angle_preset = AnglePreset::Paws;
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
            if (!dragging_orbit) {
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
            show_temp_bubble(custom_bubble.empty() ? default_bubble(next) : custom_bubble, 2.0f);
        }
    }

    void trigger_pat() {
        pat_time = time;
        ++pat_counter;
        static const char* PRISM_LINES[3] = {"四爪稳稳悬停", "双击切换双视角", "反重力场在线"};
        static const char* FERRO_LINES[3] = {"流光共振中", "液态Q弹回弹！", "波纹同步完成"};
        static const char* MOBIUS_LINES[3] = {"拓扑零损耗", "引力核已充能", "脉冲轨道畅通"};
        const char** arr = (pet == PetId::Prism) ? PRISM_LINES
                         : (pet == PetId::Ferro) ? FERRO_LINES : MOBIUS_LINES;
        show_temp_bubble(arr[pat_counter % 3], 1.8f);
    }

    std::optional<BubbleSpec> active_bubble() const {
        if (time < temp_bubble_exp && !temp_bubble_text.empty()) {
            return BubbleSpec{temp_bubble_text, BubbleTone::Normal, dark};
        }
        if (is_persistent_bubble(state)) {
            std::string txt = custom_persistent_bubble.empty()
                ? default_bubble(state)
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
        if (is_morphing()) return false;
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
        }
        if (dragging_orbit || auto_orbit) return false;
        if (subagents > 0) return false;
        if (time - pat_time < 0.9f) return false;
        if (time < temp_bubble_exp) return false;
        if (std::fabs(target_rot_x - rot_x) > 0.012f || std::fabs(target_rot_y - rot_y) > 0.012f) return false;
        return true;
    }

    int target_fps() const {
        int hz = std::max(60, display_hz);
        if (is_morphing()) return std::min(60, hz);
        bool interactive = dragging_orbit
            || std::fabs(target_rot_x - rot_x) > 0.01f
            || std::fabs(target_rot_y - rot_y) > 0.01f;
        if (power_tier == PowerTier::Ac) {
            if (state == AgentState::Sleep) return 15;
            if (interactive) return hz;
            if (state == AgentState::Idle && subagents == 0) return std::min(60, hz);
            return hz > 120 ? (hz / 2) : hz;
        } else {
            if (state == AgentState::Sleep) return 8;
            if (subagents > 0) return 18;
            if (state == AgentState::Attention || state == AgentState::Streaming || state == AgentState::Error || (time - pat_time) < 0.7f) {
                return 12;
            }
            return 8;
        }
    }

    void step(float dt) {
        time += dt;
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
    }

    /// All 10 orbiters revolve strictly CLOCKWISE along a 6°..15° equatorial belt
    void compute_orbiters(
        float aspect, float pet_center_y,
        std::vector<OrbiterInstance>& back_out,
        std::vector<OrbiterInstance>& front_out
    ) const {
        back_out.clear();
        front_out.clear();
        int n = std::clamp(subagents, 0, 10);
        if (n == 0) return;
        float inv_n = (PI * 2.0f) / static_cast<float>(n);
        constexpr float base_r = 0.64f;
        static constexpr float tilts[5] = {0.12f, 0.17f, 0.21f, 0.25f, 0.14f};
        static constexpr float rolls[5] = {-0.22f, 0.12f, -0.11f, 0.25f, -0.16f};
        for (int i = 0; i < n; ++i) {
            int shell = i % 3;
            int lane = i % 5;
            float tilt = tilts[lane], roll = rolls[lane];
            float r_scale = 0.88f + static_cast<float>(shell) * 0.10f;
            float speed = 1.18f + static_cast<float>(shell) * 0.16f + static_cast<float>(i % 2) * 0.08f;
            float orbit_r = base_r * r_scale;
            float ang = time * speed + static_cast<float>(i) * inv_n + static_cast<float>(shell) * 0.45f;
            float sa = std::sin(ang), ca = std::cos(ang);
            float st = std::sin(tilt), ct = std::cos(tilt);
            float sr = std::sin(roll), cr = std::cos(roll);

            float lx = ca * orbit_r, lz0 = sa * orbit_r;
            float ly1 = lz0 * st, lz = lz0 * ct;
            float x0 = lx * cr - ly1 * sr;
            float y0 = lx * sr + ly1 * cr;

            float dlx = -sa * orbit_r * speed, dlz0 = ca * orbit_r * speed;
            float dly1 = dlz0 * st;
            float vx0 = dlx * cr - dly1 * sr;
            float vy0 = dlx * sr + dly1 * cr;

            float depth_norm = lz / orbit_r;
            float persp = 2.6f / (2.6f - depth_norm * 0.72f);
            bool front = lz >= 0.0f;
            float alpha = front ? (0.86f + 0.14f * std::max(0.0f, depth_norm))
                                : (0.34f + 0.36f * (1.0f + depth_norm));

            OrbiterInstance inst{};
            inst.pos_size[0] = x0 * persp;
            inst.pos_size[1] = -y0 * persp + 0.02f;
            inst.pos_size[2] = 0.135f * persp;
            inst.pos_size[3] = alpha;
            inst.vel_pad[0] = vx0 * persp;
            inst.vel_pad[1] = -vy0 * persp;
            inst.vel_pad[2] = pet_center_y;
            inst.vel_pad[3] = aspect;
            inst.color_pad[0] = SUBAGENT_COLORS[i][0];
            inst.color_pad[1] = SUBAGENT_COLORS[i][1];
            inst.color_pad[2] = SUBAGENT_COLORS[i][2];
            inst.color_pad[3] = eased_pixel_morph();
            if (front) front_out.push_back(inst);
            else back_out.push_back(inst);
        }
    }

    void build_frame_uniforms(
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

        amb_u = {};
        amb_u.a0[0] = time; amb_u.a0[1] = dark_f; amb_u.a0[2] = (bob + pat_hop) * 3.2f; amb_u.a0[3] = pet_center_y;
        amb_u.a1[0] = (state == AgentState::Attention) ? 1.0f : 0.0f;
        amb_u.a1[1] = 0.0f;
        amb_u.a1[2] = 0.0f;
        amb_u.a1[3] = pat_age;
        amb_u.a2[0] = aspect;
        amb_u.a2[1] = morph;

        if (pix_u_out) {
            PixelUniforms pu{};
            float pet_id_f = (pet == PetId::Prism) ? 0.0f : (pet == PetId::Ferro) ? 1.0f : 2.0f;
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
            *pix_u_out = pu;
        }

        pet_u = {};
        if (pet == PetId::Prism) {
            float rx = rot_x + ((dragging_orbit || auto_orbit) ? 0.0f : prism_off_rx);
            float ry = rot_y + ((dragging_orbit || auto_orbit) ? 0.0f : prism_spin_y);
            float rz = pat_wiggle + ((dragging_orbit || auto_orbit) ? 0.0f : prism_off_rz);
            float tx = (dragging_orbit || auto_orbit) ? 0.0f : prism_tx;
            if (flat > 0.001f) {
                float can_rx = (angle_preset == AnglePreset::Gemini) ? 0.0f : -PI * 0.5f;
                float can_ry = (angle_preset == AnglePreset::Gemini) ? 0.0f : PI * 0.25f;
                rx += (can_rx - rx) * flat;
                ry += (can_ry - ry) * flat;
                rz *= (1.0f - flat);
            }
            float ty = (bob + pat_hop) * 0.7f + prism_ty_extra;
            auto tr = build_turntable_mat(rx, ry, rz, tx, ty, -11.4f, 0.84f * xy_pop, z_scale);
            auto prj = mat4_perspective(12.0f * PI / 180.0f, aspect, 1.0f, 30.0f, depth_zero_to_one);
            std::memcpy(pet_u.proj, prj.data(), sizeof(pet_u.proj));
            std::memcpy(pet_u.model, tr.model.data(), sizeof(pet_u.model));
            std::memcpy(pet_u.norm_c0, tr.norm_c0, 16);
            std::memcpy(pet_u.norm_c1, tr.norm_c1, 16);
            std::memcpy(pet_u.norm_c2, tr.norm_c2, 16);
            pet_u.norm_c0[3] = morph;
            float top_mix = smoothstep(0.32f, 0.86f, tr.top_align);
            pet_u.p0[0] = top_mix; pet_u.p0[1] = prism_flow_phase; pet_u.p0[2] = prism_glow; pet_u.p0[3] = dark_f;
            pet_u.p1[0] = growth;
            pet_u.p2[0] = tint[0]; pet_u.p2[1] = tint[1]; pet_u.p2[2] = tint[2]; pet_u.p2[3] = tint_mix;
            pet_u.p3[1] = pet_center_y; pet_u.p3[2] = aspect;
        } else if (pet == PetId::Ferro) {
            float squish = (pat_age >= 0.0f && pat_age < 0.75f) ? std::sin(pat_age * 17.0f) * std::exp(-pat_age * 4.5f) : 0.0f;
            auto prj = mat4_perspective(28.0f * PI / 180.0f, aspect, 0.5f, 20.0f, depth_zero_to_one);
            std::memcpy(pet_u.proj, prj.data(), sizeof(pet_u.proj));
            pet_u.model[0] = pet_u.model[5] = pet_u.model[10] = pet_u.model[15] = 1.0f;
            pet_u.norm_c0[0] = pet_u.norm_c1[1] = pet_u.norm_c2[2] = 1.0f;
            pet_u.norm_c0[3] = morph;
            pet_u.p0[0] = ferro_phase; pet_u.p0[1] = ferro_amp; pet_u.p0[2] = 1.0f; pet_u.p0[3] = dark_f;
            pet_u.p1[0] = ferro_split; pet_u.p1[1] = squish; pet_u.p1[2] = rot_y + ferro_spin_y; pet_u.p1[3] = (rot_x + 1.16f) * 0.6f;
            pet_u.p2[0] = tint[0]; pet_u.p2[1] = tint[1]; pet_u.p2[2] = tint[2]; pet_u.p2[3] = tint_mix;
            pet_u.p3[0] = (bob + pat_hop) * 0.55f; pet_u.p3[1] = pet_center_y; pet_u.p3[2] = aspect; pet_u.p3[3] = growth;
        } else {
            float rx = rot_x + 0.55f;
            float ry = rot_y + mobius_spin_y;
            float rz = mobius_rz;
            if (flat > 0.001f) {
                rx += (-0.61f - rx) * flat;
                rz *= (1.0f - flat);
            }
            auto tr = build_turntable_mat(rx, ry, rz, 0.0f, (bob + pat_hop) * 0.55f, -5.8f, 0.92f * xy_pop, z_scale);
            auto prj = mat4_perspective(24.0f * PI / 180.0f, aspect, 0.5f, 25.0f, depth_zero_to_one);
            std::memcpy(pet_u.proj, prj.data(), sizeof(pet_u.proj));
            std::memcpy(pet_u.model, tr.model.data(), sizeof(pet_u.model));
            std::memcpy(pet_u.norm_c0, tr.norm_c0, 16);
            std::memcpy(pet_u.norm_c1, tr.norm_c1, 16);
            std::memcpy(pet_u.norm_c2, tr.norm_c2, 16);
            pet_u.norm_c0[3] = morph;
            pet_u.p0[1] = mobius_pulse_phase; pet_u.p0[3] = dark_f;
            pet_u.p1[0] = growth; pet_u.p1[1] = mobius_attention;
            pet_u.p1[2] = 1.0f; pet_u.p1[3] = mobius_pulse_boost;
            pet_u.p2[0] = tint[0]; pet_u.p2[1] = tint[1]; pet_u.p2[2] = tint[2]; pet_u.p2[3] = tint_mix;
            pet_u.p3[1] = pet_center_y; pet_u.p3[2] = aspect;
        }
    }
};

/// Minimal zero-dependency NDJSON parser for canonical Antigravity Pet IPC commands
inline std::optional<std::string> json_extract_string(const std::string& line, const char* key) {
    std::string pat = std::string("\"") + key + "\"";
    auto pos = line.find(pat);
    if (pos == std::string::npos) return std::nullopt;
    pos = line.find(':', pos + pat.size());
    if (pos == std::string::npos) return std::nullopt;
    pos = line.find('"', pos + 1);
    if (pos == std::string::npos) return std::nullopt;
    std::string out;
    for (size_t i = pos + 1; i < line.size(); ++i) {
        if (line[i] == '\\' && i + 1 < line.size()) { out.push_back(line[++i]); continue; }
        if (line[i] == '"') return out;
        out.push_back(line[i]);
    }
    return std::nullopt;
}

inline std::optional<double> json_extract_number(const std::string& line, const char* key) {
    std::string pat = std::string("\"") + key + "\"";
    auto pos = line.find(pat);
    if (pos == std::string::npos) return std::nullopt;
    pos = line.find(':', pos + pat.size());
    if (pos == std::string::npos) return std::nullopt;
    ++pos;
    while (pos < line.size() && (line[pos] == ' ' || line[pos] == '\t')) ++pos;
    char* end = nullptr;
    double v = std::strtod(line.c_str() + pos, &end);
    if (end == line.c_str() + pos) return std::nullopt;
    return v;
}

inline std::optional<bool> json_extract_bool(const std::string& line, const char* key) {
    std::string pat = std::string("\"") + key + "\"";
    auto pos = line.find(pat);
    if (pos == std::string::npos) return std::nullopt;
    pos = line.find(':', pos + pat.size());
    if (pos == std::string::npos) return std::nullopt;
    ++pos;
    while (pos < line.size() && (line[pos] == ' ' || line[pos] == '\t')) ++pos;
    if (line.compare(pos, 4, "true") == 0) return true;
    if (line.compare(pos, 5, "false") == 0) return false;
    return std::nullopt;
}

/// Apply one NDJSON line to state; returns false if "quit" was received.
inline bool apply_ipc_line(PetAppState& st, const std::string& line) {
    auto cmd = json_extract_string(line, "cmd");
    if (!cmd) return true;
    if (*cmd == "quit") return false;
    if (*cmd == "set_pet") {
        if (auto p = json_extract_string(line, "pet")) {
            if (*p == "ferro") st.pet = PetId::Ferro;
            else if (*p == "mobius") st.pet = PetId::Mobius;
            else st.pet = PetId::Prism;
            st.show_temp_bubble(pet_display_name(st.pet), 1.4f);
        }
    } else if (*cmd == "set_state") {
        if (auto s = json_extract_string(line, "state")) {
            AgentState next = AgentState::Idle;
            if (*s == "thinking") next = AgentState::Thinking;
            else if (*s == "streaming") next = AgentState::Streaming;
            else if (*s == "attention") next = AgentState::Attention;
            else if (*s == "celebrate") next = AgentState::Celebrate;
            else if (*s == "error") next = AgentState::Error;
            else if (*s == "sleep") next = AgentState::Sleep;
            auto bub = json_extract_string(line, "bubble");
            st.set_state(next, bub.value_or(""));
        }
    } else if (*cmd == "set_subagents") {
        if (auto n = json_extract_number(line, "count")) st.subagents = std::clamp(static_cast<int>(*n), 0, 10);
    } else if (*cmd == "set_tok_per_sec") {
        if (auto v = json_extract_number(line, "tok_per_sec")) st.tok_per_sec = clampf(static_cast<float>(*v), 5.0f, 200.0f);
    } else if (*cmd == "set_power") {
        if (auto t = json_extract_string(line, "tier")) {
            if (*t == "auto") {
                st.power_manual = false;
            } else {
                st.power_manual = true;
                st.power_tier = (*t == "ac") ? PowerTier::Ac : PowerTier::Battery;
            }
            std::printf("{\"event\":\"power_changed\",\"tier\":\"%s\"}\n",
                st.power_tier == PowerTier::Ac ? "ac" : "battery");
            std::fflush(stdout);
        }
    } else if (*cmd == "set_view") {
        if (auto g = json_extract_bool(line, "gemini")) {
            AnglePreset target = *g ? AnglePreset::Gemini : AnglePreset::Paws;
            bool lock_paws = (st.state == AgentState::Celebrate || st.state == AgentState::Idle || st.state == AgentState::Attention);
            AnglePreset resolved = lock_paws ? AnglePreset::Paws : target;
            if (resolved != st.angle_preset) {
                st.set_angle_preset(resolved);
                if (!is_persistent_bubble(st.state)) {
                    st.show_temp_bubble(resolved == AnglePreset::Gemini ? "Gemini 四角星" : "四爪星拱视角", 1.6f);
                }
            }
        }
    } else if (*cmd == "set_dark") {
        if (auto d = json_extract_bool(line, "dark")) st.dark = *d;
    } else if (*cmd == "pat") {
        st.trigger_pat();
    }
    return true;
}

} // namespace agpet
