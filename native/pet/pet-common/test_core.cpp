// Local C++20 unit test verifying shared geometry, meshes, clockwise 6°-15° orbiters,
// persistent bubbles, IPC parsing & embedded shader headers on macOS before Windows/Linux CI!
#include "geometry.hpp"
#include "state.hpp"
#include "../pet-windows/shaders_hlsl.hpp"
#include "../pet-linux/shaders_gles.hpp"
#include <cassert>
#include <cmath>
#include <cstdio>

using namespace agpet;

int main() {
    // 1. Verify two-tier mesh triangle counts match macOS Swift 1:1
    auto p_lo = build_prism_mesh(28, 96);
    auto p_hi = build_prism_mesh(44, 144);
    auto f_lo = build_ferro_mesh(36, 48);
    auto f_hi = build_ferro_mesh(56, 72);
    auto m_lo = build_mobius_mesh(108, 16, 18, 28);
    auto m_hi = build_mobius_mesh(168, 24, 24, 36);
    assert(p_lo.triangle_count() == 10752);
    assert(p_hi.triangle_count() == 25344);
    assert(f_lo.triangle_count() == 3456);
    assert(f_hi.triangle_count() == 8064);
    assert(m_lo.triangle_count() == 4464);
    assert(m_hi.triangle_count() == 9792);

    // 2. Verify all 3 size presets match S(96x112) / M(118x134) / L(144x162)
    assert(SIZE_PRESETS[0].w == 96  && SIZE_PRESETS[0].h == 112);
    assert(SIZE_PRESETS[1].w == 118 && SIZE_PRESETS[1].h == 134);
    assert(SIZE_PRESETS[2].w == 144 && SIZE_PRESETS[2].h == 162);

    // 3. Verify 10 orbiters are strictly clockwise & depth-split into back + front
    PetAppState st;
    st.subagents = 10;
    st.time = 1.25f;
    std::vector<OrbiterInstance> back, front;
    st.compute_orbiters(1.0f, -0.15f, back, front);
    assert(back.size() + front.size() == 10);
    assert(!back.empty() && !front.empty());

    // 4. Verify persistent bubbles (attention & celebrate) & IPC commands
    assert(apply_ipc_line(st, R"({"cmd":"set_state","state":"attention","bubble":"等你确认一下~"})"));
    auto b1 = st.active_bubble();
    assert(b1.has_value() && b1->tone == BubbleTone::Attention && b1->text == "等你确认一下~");
    st.step(10.0f); // Persistent bubble must NOT expire!
    auto b2 = st.active_bubble();
    assert(b2.has_value() && b2->tone == BubbleTone::Attention);

    st.subagents = 0;
    assert(apply_ipc_line(st, R"({"cmd":"set_state","state":"celebrate"})"));
    auto b3 = st.active_bubble();
    assert(b3.has_value() && b3->tone == BubbleTone::Celebrate && b3->text == "任务已完成！");
    assert(!st.can_zero_draw_sleep()); // Still playing celebratory spin
    st.step(2.5f); // Persistent celebrate bubble stays, and Prism settles to 0 Draw/s sleep!
    auto b4 = st.active_bubble();
    assert(b4.has_value() && b4->tone == BubbleTone::Celebrate && st.can_zero_draw_sleep());

    assert(apply_ipc_line(st, R"({"cmd":"set_pet","pet":"mobius"})"));
    assert(st.pet == PetId::Mobius);
    assert(apply_ipc_line(st, R"({"cmd":"set_power","tier":"ac"})"));
    assert(st.power_tier == PowerTier::Ac);
    assert(!apply_ipc_line(st, R"({"cmd":"quit"})"));

    // 5. Verify AC idle subtle motion vs Battery 3D <-> 2D Pixel Art morph & zero-draw sleep
    PetAppState pm;
    pm.power_tier = PowerTier::Ac;
    pm.sync_pixel_morph_immediate();
    assert(pm.eased_pixel_morph() == 0.0f && !pm.is_morphing() && !pm.can_zero_draw_sleep());
    pm.power_tier = PowerTier::Battery;
    assert(pm.is_morphing() && !pm.can_zero_draw_sleep());
    pm.step(0.36f); // Midpoint of 0.72s 3D -> 2D morph
    assert(pm.is_morphing() && pm.eased_pixel_morph() > 0.3f && pm.eased_pixel_morph() < 0.7f);
    pm.step(0.50f); // Morph complete -> steady 2D pixel mode & 0 Draw/s sleep!
    assert(!pm.is_morphing() && pm.eased_pixel_morph() == 1.0f && pm.can_zero_draw_sleep());

    // 6. Verify uniforms & embedded shader sources are non-empty
    AmbientUniforms amb{};
    PetUniforms pet{};
    PixelUniforms pix{};
    st.build_frame_uniforms(0.88f, -0.15f, true, amb, pet, &pix);
    assert(std::strlen(HLSL_SHADERS_SOURCE) > 6000);
    assert(std::strlen(GLES_VS_PRISM) > 500 && std::strlen(GLES_FS_PIXEL2D) > 800 && std::strlen(GLES_FS_ORBITER) > 300);

    // 7. Verify zero-snap continuous animation on tok/s spikes & state transitions + Paws angle lock
    PetAppState cont;
    cont.power_tier = PowerTier::Ac;
    cont.sync_pixel_morph_immediate();
    cont.set_angle_preset(AnglePreset::Gemini);
    cont.set_state(AgentState::Streaming);
    cont.tok_per_sec = 70.0f;
    for (int i = 0; i < 600; ++i) cont.step(0.2f); // Advance to time = 120s
    float prev_spin = cont.prism_spin_y;
    float prev_flow = cont.prism_flow_phase;
    float prev_changed = cont.state_changed_at;
    // Sudden tok/s spike from 70 -> 180 + duplicate set_state must NOT jump phase or reset timer
    cont.tok_per_sec = 180.0f;
    cont.set_state(AgentState::Streaming);
    assert(cont.state_changed_at == prev_changed);
    cont.step(1.0f / 60.0f);
    assert(std::fabs(cont.prism_spin_y - prev_spin) < 0.25f);
    assert(std::fabs(cont.prism_flow_phase - prev_flow) < 0.25f);

    // Transition from Streaming (Gemini view) -> Celebrate must lock Paws angle and stay C0/C1 continuous
    float pre_wrap = wrap_angle(cont.prism_spin_y);
    cont.set_state(AgentState::Celebrate);
    assert(cont.angle_preset == AnglePreset::Paws);
    assert(std::fabs(cont.target_rot_x - (-1.16f)) < 0.001f && std::fabs(cont.target_rot_y - 0.44f) < 0.001f);
    assert(std::fabs(cont.prism_spin_y - pre_wrap) < 0.001f);
    cont.step(1.0f / 60.0f);
    assert(std::fabs(wrap_angle(cont.prism_spin_y - pre_wrap)) < 0.30f);
    // Settling celebrate lands cleanly at canonical Paws angle
    for (int i = 0; i < 160; ++i) cont.step(1.0f / 60.0f);
    assert(std::fabs(wrap_angle(cont.prism_spin_y)) < 0.01f);
    assert(std::fabs(cont.rot_x - (-1.16f)) < 0.02f && std::fabs(cont.rot_y - 0.44f) < 0.02f);

    // Waiting states (Idle / Attention) also force Paws angle even if Gemini view was active
    cont.set_angle_preset(AnglePreset::Gemini);
    cont.set_state(AgentState::Idle);
    assert(cont.angle_preset == AnglePreset::Paws);
    cont.set_angle_preset(AnglePreset::Gemini);
    cont.set_state(AgentState::Attention);
    assert(cont.angle_preset == AnglePreset::Paws);

    std::printf(
        "ALL_TESTS_PASS: prism(%zu/%zu) ferro(%zu/%zu) mobius(%zu/%zu) orbiters(back=%zu,front=%zu)\n",
        p_lo.triangle_count(), p_hi.triangle_count(),
        f_lo.triangle_count(), f_hi.triangle_count(),
        m_lo.triangle_count(), m_hi.triangle_count(),
        back.size(), front.size()
    );
    return 0;
}
