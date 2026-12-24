// Local C++20 unit test verifying shared geometry (4 pets), rocket-launch/deorbit orbiters,
// 3-stage orb switch morph, glazed-gummy spring physics, persistent bubbles, IPC & embedded shaders!
#include "geometry.hpp"
#include "state.hpp"
#include "sprite_assets.hpp"
#include "../pet-windows/shaders_hlsl.hpp"
#include "../pet-linux/shaders_gles.hpp"
#include <cassert>
#include <cmath>
#include <cstdio>
#include <cstring>

using namespace agpet;

int main() {
    // 1. Verify two-tier mesh triangle counts for all 4 pets match macOS Swift 1:1
    auto p_lo = build_prism_mesh(28, 96);
    auto p_hi = build_prism_mesh(44, 144);
    auto f_lo = build_ferro_mesh(36, 48);
    auto f_hi = build_ferro_mesh(56, 72);
    auto m_lo = build_mobius_mesh(108, 16, 18, 28);
    auto m_hi = build_mobius_mesh(168, 24, 24, 36);
    auto g_lo = build_gemini_mesh(22, 112);
    auto g_hi = build_gemini_mesh(34, 176);
    assert(p_lo.triangle_count() == 10752);
    assert(p_hi.triangle_count() == 25344);
    assert(f_lo.triangle_count() == 3456);
    assert(f_hi.triangle_count() == 8064);
    assert(m_lo.triangle_count() == 4464);
    assert(m_hi.triangle_count() == 9792);
    assert(g_lo.triangle_count() == 9856);
    assert(g_hi.triangle_count() == 23936);
    for (const auto& v : g_lo.vertices) {
        float nl = std::sqrt(v.norm[0] * v.norm[0] + v.norm[1] * v.norm[1] + v.norm[2] * v.norm[2]);
        assert(nl > 0.99f && nl < 1.01f);
    }

    // 2. Verify all 3 size presets match S(96x112) / M(118x134) / L(144x162) & 4-pet cycle
    assert(SIZE_PRESETS[0].w == 96  && SIZE_PRESETS[0].h == 112);
    assert(SIZE_PRESETS[1].w == 118 && SIZE_PRESETS[1].h == 134);
    assert(SIZE_PRESETS[2].w == 144 && SIZE_PRESETS[2].h == 162);
    assert(next_pet(PetId::Prism) == PetId::Gemini);
    assert(next_pet(PetId::Gemini) == PetId::Ferro);
    assert(next_pet(PetId::Ferro) == PetId::Mobius);
    assert(next_pet(PetId::Mobius) == PetId::GeminiChan);
    assert(next_pet(PetId::GeminiChan) == PetId::NekoChan);
    assert(next_pet(PetId::NekoChan) == PetId::ShibaChan);
    assert(next_pet(PetId::ShibaChan) == PetId::GhostChan);
    assert(next_pet(PetId::GhostChan) == PetId::Prism);

    // 2b. Verify all 4 embedded chibi anime sprites and SpriteUniforms state mapping
    for (PetId sp : {PetId::GeminiChan, PetId::NekoChan, PetId::ShibaChan, PetId::GhostChan}) {
        assert(is_sprite_pet(sp));
        auto view = embedded_sprite_png(pet_id_str(sp));
        assert(view.data != nullptr && view.len > 10000);
        // PNG magic header
        assert(view.data[0] == 0x89 && view.data[1] == 'P' && view.data[2] == 'N' && view.data[3] == 'G');
    }
    {
        PetAppState sp_st;
        sp_st.switch_to_pet(PetId::GeminiChan, true);
        sp_st.set_state(AgentState::Celebrate);
        SpriteUniforms su{};
        sp_st.build_sprite_uniforms(0.88f, -0.15f, 4, 2, su);
        assert(su.s1[0] == 1.0f && su.s1[1] == 1.0f); // Celebrate cell (col=1, row=1)
        assert(su.s0[3] > 0.99f);
        assert(apply_ipc_line(sp_st, R"({"cmd":"set_custom_sprite","pet":"gemini_chan","path":"/tmp/custom.png"})"));
        assert(sp_st.custom_sprite_dirty && sp_st.custom_sprite_paths[0] == "/tmp/custom.png");
    }
    assert(std::strstr(HLSL_SHADERS_SOURCE, "ps_sprite2d") != nullptr);
    assert(std::strstr(GLES_FS_SPRITE2D, "uSpriteTex") != nullptr);

    // 3. Verify 10 orbiters rocket-launch -> orbiting (depth-split back + front) -> spiral deorbit + host bounce
    PetAppState st;
    st.subagents = 10;
    for (int i = 0; i < 90; ++i) st.step(1.0f / 60.0f); // 1.5s: all 10 staggered launches complete
    std::vector<OrbiterInstance> back, front;
    st.compute_orbiters(1.0f, -0.15f, back, front);
    assert(back.size() + front.size() == 10);
    assert(!back.empty() && !front.empty());
    assert(st.has_active_orbiters());

    // Drop subagents to 0 -> must enter Returning spiral decay and bounce host body upon absorption
    st.subagents = 0;
    st.wiggle_vel_x = st.wiggle_vel_y = st.whip_vel_x = st.whip_vel_y = 0.0f;
    bool saw_returning = false;
    bool saw_absorb_bounce = false;
    for (int i = 0; i < 160; ++i) {
        st.step(1.0f / 60.0f);
        for (const auto& slot : st.orbiter_slots) {
            if (slot.phase == OrbiterPhase::Returning) saw_returning = true;
        }
        if (std::fabs(st.wiggle_vel_x) > 0.1f || std::fabs(st.wiggle_vel_y) > 0.1f) {
            saw_absorb_bounce = true;
        }
    }
    assert(saw_returning && saw_absorb_bounce);
    assert(!st.has_active_orbiters());

    // 4. Verify persistent bubbles (attention & celebrate) & IPC commands including Gemini
    assert(apply_ipc_line(st, R"({"cmd":"set_state","state":"attention","bubble":"等你确认一下~"})"));
    auto b1 = st.active_bubble();
    assert(b1.has_value() && b1->tone == BubbleTone::Attention && b1->text == "等你确认一下~");
    st.step(10.0f); // Persistent bubble must NOT expire!
    auto b2 = st.active_bubble();
    assert(b2.has_value() && b2->tone == BubbleTone::Attention);

    assert(apply_ipc_line(st, R"({"cmd":"set_state","state":"celebrate"})"));
    auto b3 = st.active_bubble();
    assert(b3.has_value() && b3->tone == BubbleTone::Celebrate && b3->text == "任务已完成！");
    assert(!st.can_zero_draw_sleep()); // Still playing celebratory spin
    for (int i = 0; i < 160; ++i) st.step(1.0f / 60.0f); // Settle springs + celebratory spin
    auto b4 = st.active_bubble();
    assert(b4.has_value() && b4->tone == BubbleTone::Celebrate && st.can_zero_draw_sleep());

    assert(apply_ipc_line(st, R"({"cmd":"set_pet","pet":"gemini"})"));
    assert(st.pet == PetId::Gemini && st.switch_active);
    assert(apply_ipc_line(st, R"({"cmd":"set_pet","pet":"invalid_pet"})"));
    assert(st.pet == PetId::Gemini); // Unknown pet ignored
    assert(apply_ipc_line(st, R"({"cmd":"set_state","state":"invalid_state"})"));
    assert(st.state == AgentState::Celebrate); // Unknown state ignored
    assert(apply_ipc_line(st, R"({"cmd":"set_state","state":"attention","bubble":null,"extra":"ignored"})"));
    auto b_null = st.active_bubble();
    assert(b_null.has_value() && b_null->text == "等你确认一下~"); // null bubble must not steal "extra"
    assert(apply_ipc_line(st, R"({"cmd":"set_state","state":"error","bubble":"\u62A5\u9519 \"state\":\"idle\""})"));
    auto b_esc = st.active_bubble();
    assert(b_esc.has_value() && st.state == AgentState::Error && b_esc->text == "报错 \"state\":\"idle\"");
    assert(parse_locale("  zh-TW \n") == PetLocale::ZhHant);
    assert(apply_ipc_line(st, R"({"cmd":"set_power","tier":"ac"})"));
    assert(st.power_tier == PowerTier::Ac && st.power_manual);
    assert(apply_ipc_line(st, R"({"cmd":"set_power","tier":"auto"})", []() { return PowerTier::Battery; }));
    assert(st.power_tier == PowerTier::Battery && !st.power_manual);
    assert(apply_ipc_line(st, R"({"cmd":"set_power","tier":"ac"})"));
    assert(st.power_tier == PowerTier::Ac);
    assert(!apply_ipc_line(st, R"({"cmd":"quit"})"));

    // 5. Verify 3-stage mutually-exclusive orb switch morph (Phase 1 -> Phase 2 orb -> Phase 3 bloom)
    PetAppState sw;
    sw.power_tier = PowerTier::Ac;
    sw.sync_pixel_morph_immediate();
    sw.switch_to_pet(PetId::Gemini, false);
    assert(sw.switch_active && sw.rendered_pet == PetId::Prism);

    AmbientUniforms amb{};
    PetUniforms pet{};
    PixelUniforms pix{};
    // Phase 1 midpoint (t ~ 0.21)
    sw.step(0.12f);
    auto v1 = sw.pet_switch_visuals();
    auto plan1 = sw.build_frame_uniforms(0.88f, -0.15f, true, amb, pet, &pix);
    assert(!v1.show_orb_only && v1.ball_amt > 0.2f && v1.ball_amt < 0.9f);
    assert(!plan1.show_orb_only && plan1.draw_pet == PetId::Prism);

    // Phase 2 pure orb beat (t ~ 0.48)
    sw.step(0.15f);
    auto v2 = sw.pet_switch_visuals();
    auto plan2 = sw.build_frame_uniforms(0.88f, -0.15f, true, amb, pet, &pix);
    assert(v2.show_orb_only && v2.orb_scale > 0.40f && v2.orb_scale < 0.52f);
    assert(plan2.show_orb_only && plan2.draw_pet == PetId::Ferro);

    // Phase 3 bloom out of orb (t ~ 0.72)
    sw.step(0.13f);
    auto v3 = sw.pet_switch_visuals();
    auto plan3 = sw.build_frame_uniforms(0.88f, -0.15f, true, amb, pet, &pix);
    assert(!v3.show_orb_only && sw.rendered_pet == PetId::Gemini);
    assert(!plan3.show_orb_only && plan3.draw_pet == PetId::Gemini);
    assert(v3.ball_amt > 0.05f && v3.ball_amt < 0.85f && v3.pet_scale >= 1.0f);

    // Finish switch
    sw.step(0.25f);
    assert(!sw.switch_active && sw.rendered_pet == PetId::Gemini);

    // 6. Verify AC idle subtle motion vs Battery 3D <-> 2D Pixel Art morph & zero-draw sleep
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

    // 7. Verify shared jelly springs (gaze + poke + drag whip) & Gemini CW speed-linked spin + upright stop
    PetAppState gm;
    gm.switch_to_pet(PetId::Gemini, true);
    gm.power_tier = PowerTier::Ac;
    gm.sync_pixel_morph_immediate();
    gm.update_cursor_gaze(0.8f, -0.6f, true);
    gm.trigger_pat(0.7f, 0.5f, false);
    gm.inject_drag_impulse(20.0f, -15.0f);
    gm.step(1.0f / 60.0f);
    assert(gm.gaze_x > 0.0f && gm.gaze_y < 0.0f);
    assert(std::fabs(gm.wiggle_x) > 0.01f && std::fabs(gm.whip_x) > 0.01f);

    gm.set_state(AgentState::Thinking);
    for (int i = 0; i < 60; ++i) gm.step(1.0f / 60.0f);
    float slow_cw_vel = gm.gemini_cw_vel;
    assert(slow_cw_vel > 0.8f && slow_cw_vel < 1.3f);

    gm.tok_per_sec = 120.0f;
    gm.set_state(AgentState::Streaming);
    for (int i = 0; i < 90; ++i) gm.step(1.0f / 60.0f);
    assert(gm.gemini_cw_vel > 3.0f && gm.gemini_think_amp > 0.10f);

    gm.set_state(AgentState::Idle);
    for (int i = 0; i < 240; ++i) gm.step(1.0f / 60.0f);
    assert(!gm.gemini_cw_stopping && std::fabs(gm.gemini_cw_angle) < 0.002f);

    // 8. Verify uniforms & embedded HLSL/GLES shader sources contain all upgraded entry points & shared helpers
    st.build_frame_uniforms(0.88f, -0.15f, true, amb, pet, &pix);
    assert(std::strlen(HLSL_SHADERS_SOURCE) > 12000);
    assert(std::strstr(HLSL_SHADERS_SOURCE, "sample_gummy_dye_4") != nullptr);
    assert(std::strstr(HLSL_SHADERS_SOURCE, "switch_orb_palette") != nullptr);
    assert(std::strstr(HLSL_SHADERS_SOURCE, "glazed_gummy_shade") != nullptr);
    assert(std::strstr(HLSL_SHADERS_SOURCE, "vs_gemini") != nullptr);
    assert(std::strstr(HLSL_SHADERS_SOURCE, "ps_gemini") != nullptr);
    assert(std::strstr(HLSL_SHADERS_SOURCE, "vs_bubble") != nullptr);
    assert(std::strstr(HLSL_SHADERS_SOURCE, "ps_bubble") != nullptr);
    assert(std::strstr(HLSL_SHADERS_SOURCE, "sample_gummy_dye_4") < std::strstr(HLSL_SHADERS_SOURCE, "switch_orb_palette"));

    const char* gles_all[] = {
        GLES_VS_PRISM, GLES_FS_PRISM, GLES_VS_FERRO, GLES_FS_FERRO,
        GLES_VS_MOBIUS, GLES_FS_MOBIUS, GLES_VS_GEMINI, GLES_FS_GEMINI,
        GLES_VS_FULLSCREEN, GLES_FS_AMBIENT, GLES_FS_PIXEL2D,
        GLES_VS_ORBITER, GLES_FS_ORBITER, GLES_VS_BUBBLE, GLES_FS_BUBBLE
    };
    for (const char* s : gles_all) {
        assert(std::strncmp(s, "#version 300 es\n", 16) == 0);
    }
    assert(std::strstr(GLES_FS_GEMINI, "glazed_gummy_shade") != nullptr);
    assert(std::strstr(GLES_FS_GEMINI, "sample_gummy_dye_4") < std::strstr(GLES_FS_GEMINI, "switch_orb_palette"));
    assert(std::strstr(GLES_FS_PIXEL2D, "gemini_2d_radius") != nullptr);
    assert(std::strstr(GLES_FS_ORBITER, "starMetric") != nullptr);

    // 9. Verify zero-snap continuous animation on tok/s spikes & state transitions + Paws angle lock
    PetAppState cont;
    cont.power_tier = PowerTier::Ac;
    cont.sync_pixel_morph_immediate();
    cont.set_angle_preset(AnglePreset::Gemini);
    cont.set_state(AgentState::Streaming);
    cont.tok_per_sec = 70.0f;
    for (int i = 0; i < 600; ++i) cont.step(0.2f);
    float prev_spin = cont.prism_spin_y;
    float prev_flow = cont.prism_flow_phase;
    float prev_changed = cont.state_changed_at;
    cont.tok_per_sec = 180.0f;
    cont.set_state(AgentState::Streaming);
    assert(cont.state_changed_at == prev_changed);
    cont.step(1.0f / 60.0f);
    assert(std::fabs(cont.prism_spin_y - prev_spin) < 0.25f);
    assert(std::fabs(cont.prism_flow_phase - prev_flow) < 0.25f);

    float pre_wrap = wrap_angle(cont.prism_spin_y);
    cont.set_state(AgentState::Celebrate);
    assert(cont.angle_preset == AnglePreset::Paws);
    assert(std::fabs(cont.target_rot_x - (-1.16f)) < 0.001f && std::fabs(cont.target_rot_y - 0.44f) < 0.001f);
    assert(std::fabs(cont.prism_spin_y - pre_wrap) < 0.001f);
    cont.step(1.0f / 60.0f);
    assert(std::fabs(wrap_angle(cont.prism_spin_y - pre_wrap)) < 0.30f);
    for (int i = 0; i < 160; ++i) cont.step(1.0f / 60.0f);
    assert(std::fabs(wrap_angle(cont.prism_spin_y)) < 0.01f);
    assert(std::fabs(cont.rot_x - (-1.16f)) < 0.02f && std::fabs(cont.rot_y - 0.44f) < 0.02f);

    cont.set_angle_preset(AnglePreset::Gemini);
    cont.set_state(AgentState::Idle);
    assert(cont.angle_preset == AnglePreset::Paws);
    cont.set_angle_preset(AnglePreset::Gemini);
    cont.set_state(AgentState::Attention);
    assert(cont.angle_preset == AnglePreset::Paws);

    // 10. Verify Dev Mode gating: next_pet(dev_mode=false) stays within 4 stable pets,
    //     set_pet blocks dev pets when dev_mode=false, and set_dev_mode=false reverts dev pets to Prism.
    assert(next_pet(PetId::Prism, false) == PetId::Gemini);
    assert(next_pet(PetId::Mobius, false) == PetId::Prism);
    assert(next_pet(PetId::GeminiChan, false) == PetId::Prism);
    {
        PetAppState dm;
        assert(!dm.dev_mode && dm.pet == PetId::Prism);
        assert(apply_ipc_line(dm, R"({"cmd":"set_pet","pet":"gemini_chan"})"));
        assert(dm.pet == PetId::Prism);
        assert(apply_ipc_line(dm, R"({"cmd":"set_dev_mode","enabled":true})"));
        assert(dm.dev_mode);
        assert(apply_ipc_line(dm, R"({"cmd":"set_pet","pet":"neko_chan"})"));
        assert(dm.pet == PetId::NekoChan);
        assert(apply_ipc_line(dm, R"({"cmd":"set_dev_mode","enabled":false})"));
        assert(!dm.dev_mode && dm.pet == PetId::Prism);
    }

    // 11. Verify REQ-029: only Prism changes angle on standalone Gemini view (including while Idle), and never on battery power
    {
        PetAppState ang;
        ang.power_tier = PowerTier::Ac;
        ang.set_state(AgentState::Idle);
        // Prism on AC flips to Gemini angle even while Idle
        assert(apply_ipc_line(ang, R"({"cmd":"set_view","gemini":true})"));
        assert(ang.angle_preset == AnglePreset::Gemini);
        assert(apply_ipc_line(ang, R"({"cmd":"set_view","gemini":false})"));
        assert(ang.angle_preset == AnglePreset::Paws);

        // Non-Prism pets never change angle on set_view
        ang.switch_to_pet(PetId::Ferro, true);
        assert(ang.angle_preset == AnglePreset::Paws);
        assert(apply_ipc_line(ang, R"({"cmd":"set_view","gemini":true})"));
        assert(ang.angle_preset == AnglePreset::Paws);

        // Prism on Battery never changes angle on set_view or set_state
        ang.switch_to_pet(PetId::Prism, true);
        ang.power_tier = PowerTier::Battery;
        assert(apply_ipc_line(ang, R"({"cmd":"set_view","gemini":true})"));
        assert(ang.angle_preset == AnglePreset::Paws);
        ang.set_angle_preset(AnglePreset::Gemini);
        assert(apply_ipc_line(ang, R"({"cmd":"set_view","gemini":false})"));
        assert(ang.angle_preset == AnglePreset::Gemini);
        ang.set_state(AgentState::Idle);
        assert(ang.angle_preset == AnglePreset::Gemini);
    }

    std::printf(
        "ALL_TESTS_PASS: prism(%zu/%zu) ferro(%zu/%zu) mobius(%zu/%zu) gemini(%zu/%zu) orbiters(back=%zu,front=%zu)\n",
        p_lo.triangle_count(), p_hi.triangle_count(),
        f_lo.triangle_count(), f_hi.triangle_count(),
        m_lo.triangle_count(), m_hi.triangle_count(),
        g_lo.triangle_count(), g_hi.triangle_count(),
        back.size(), front.size()
    );
    return 0;
}
