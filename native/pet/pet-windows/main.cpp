// Antigravity Native 3D Desktop Pet — Windows Pure Native (Win32 + D3D11 + DirectComposition + DirectWrite)
// Targets: win32-x64 & win32-arm64, zero external dependencies, static CRT (/MT).

#define WIN32_LEAN_AND_MEAN
#define NOMINMAX
#ifndef _WIN32_WINNT
#define _WIN32_WINNT 0x0A00
#endif
#ifndef WINVER
#define WINVER 0x0A00
#endif
#include <windows.h>
#ifndef WS_EX_NOREDIRECTIONBITMAP
#define WS_EX_NOREDIRECTIONBITMAP 0x00200000L
#endif
#include <windowsx.h>
#include <d3d11.h>
#include <dxgi1_3.h>
#include <d3dcompiler.h>
#include <dcomp.h>
#include <d2d1_1.h>
#include <dwrite.h>
#include <wrl/client.h>

#include "../pet-common/geometry.hpp"
#include "../pet-common/state.hpp"
#include "shaders_hlsl.hpp"

#include <chrono>
#include <cstdio>
#include <iostream>
#include <map>
#include <string>
#include <thread>
#include <vector>

#pragma comment(lib, "d3d11.lib")
#pragma comment(lib, "dxgi.lib")
#pragma comment(lib, "d3dcompiler.lib")
#pragma comment(lib, "dcomp.lib")
#pragma comment(lib, "d2d1.lib")
#pragma comment(lib, "dwrite.lib")
#pragma comment(lib, "user32.lib")
#pragma comment(lib, "gdi32.lib")

using Microsoft::WRL::ComPtr;
using namespace agpet;

static constexpr UINT WM_APP_IPC = WM_APP + 1;
static constexpr UINT_PTR TIMER_FRAME = 1;
static constexpr float PET_CENTER_NDC_Y = -0.15f;

// Right-click menu command IDs (production user controls only; agent runtime state comes strictly from host IPC)
enum MenuCmd : UINT {
    ID_PET_PRISM = 1001, ID_PET_FERRO, ID_PET_MOBIUS,
    ID_SZ_0 = 1040, ID_SZ_1, ID_SZ_2,
    ID_POWER_AUTO = 1045, ID_POWER_3D, ID_POWER_2D,
    ID_TOGGLE_POWER = 1050, ID_FLIP_ANGLE, ID_OPEN_HOST, ID_QUIT
};

struct alignas(16) BubbleCB {
    float rect[4];
    float params[4];
};

struct GpuMesh {
    ComPtr<ID3D11Buffer> vb;
    ComPtr<ID3D11Buffer> ib;
    UINT index_count = 0;
    size_t tris = 0;
};

static std::wstring utf8_to_wide(const std::string& s) {
    if (s.empty()) return {};
    int len = MultiByteToWideChar(CP_UTF8, 0, s.c_str(), static_cast<int>(s.size()), nullptr, 0);
    std::wstring out(len, L'\0');
    MultiByteToWideChar(CP_UTF8, 0, s.c_str(), static_cast<int>(s.size()), out.data(), len);
    return out;
}

static bool detect_win_on_battery() {
    SYSTEM_POWER_STATUS sps{};
    if (!GetSystemPowerStatus(&sps)) return false;
    return sps.ACLineStatus == 0 && (sps.BatteryFlag & 128) == 0;
}

static bool detect_win_dark_mode() {
    DWORD val = 1, sz = sizeof(val);
    if (RegGetValueW(
            HKEY_CURRENT_USER,
            L"Software\\Microsoft\\Windows\\CurrentVersion\\Themes\\Personalize",
            L"AppsUseLightTheme",
            RRF_RT_REG_DWORD, nullptr, &val, &sz) == ERROR_SUCCESS) {
        return val == 0;
    }
    return false;
}

static void activate_antigravity_win() {
    EnumWindows([](HWND h, LPARAM) -> BOOL {
        if (!IsWindowVisible(h)) return TRUE;
        wchar_t title[256]{};
        GetWindowTextW(h, title, 256);
        if (wcsstr(title, L"Antigravity") != nullptr && wcsstr(title, L"Antigravity Pet") == nullptr) {
            if (IsIconic(h)) ShowWindow(h, SW_RESTORE);
            SetForegroundWindow(h);
            return FALSE;
        }
        return TRUE;
    }, 0);
}

struct WinPetApp {
    HWND hwnd = nullptr;
    PetAppState state;
    UINT dpi = 96;
    int px_w = 118, px_h = 134;
    bool animating = false;
    std::chrono::steady_clock::time_point last_frame = std::chrono::steady_clock::now();

    // Drag / click tracking
    bool left_down = false, right_down = false, right_dragged = false;
    POINT down_pt{}, last_pt{};
    ULONGLONG last_click_ms = 0;

    // D3D11 + DirectComposition + Direct2D/DirectWrite
    ComPtr<ID3D11Device> dev;
    ComPtr<ID3D11DeviceContext> ctx;
    ComPtr<IDXGISwapChain1> swapchain;
    ComPtr<IDCompositionDevice> dcomp_dev;
    ComPtr<IDCompositionTarget> dcomp_target;
    ComPtr<IDCompositionVisual> dcomp_visual;

    ComPtr<ID3D11Texture2D> msaa_tex;
    ComPtr<ID3D11RenderTargetView> msaa_rtv;
    ComPtr<ID3D11DepthStencilView> depth_dsv;
    ComPtr<ID3D11BlendState> premul_blend;
    ComPtr<ID3D11DepthStencilState> depth_write_state;
    ComPtr<ID3D11DepthStencilState> depth_none_state;
    ComPtr<ID3D11RasterizerState> rs_none_ccw;
    ComPtr<ID3D11RasterizerState> rs_back_ccw;

    ComPtr<ID3D11VertexShader> vs_prism, vs_ferro, vs_mobius, vs_full, vs_orb, vs_bub;
    ComPtr<ID3D11PixelShader> ps_prism, ps_ferro, ps_mobius, ps_amb, ps_orb, ps_bub, ps_pix;
    ComPtr<ID3D11InputLayout> mesh_il, orb_il;
    ComPtr<ID3D11Buffer> pet_cb, amb_cb, bub_cb, pix_cb, orb_vb;
    ComPtr<ID3D11SamplerState> bub_sampler;

    // Direct2D/DirectWrite bubble texture cache (re-rasterized ONLY when text/tone/dark changes!)
    ComPtr<ID2D1Factory1> d2d_factory;
    ComPtr<IDWriteFactory> dwrite_factory;
    ComPtr<ID3D11ShaderResourceView> bub_srv;
    int bub_w = 0, bub_h = 0;
    std::optional<BubbleSpec> cached_bubble;

    std::map<std::string, GpuMesh> meshes;
    std::vector<OrbiterInstance> back_insts, front_insts;

    bool init_d3d() {
        UINT flags = D3D11_CREATE_DEVICE_BGRA_SUPPORT;
        D3D_FEATURE_LEVEL fl{};
        if (FAILED(D3D11CreateDevice(nullptr, D3D_DRIVER_TYPE_HARDWARE, nullptr, flags, nullptr, 0,
                                     D3D11_SDK_VERSION, &dev, &fl, &ctx))) {
            return false;
        }

        ComPtr<IDXGIDevice> dxgi_dev;
        ComPtr<IDXGIAdapter> adapter;
        ComPtr<IDXGIFactory2> factory;
        dev.As(&dxgi_dev);
        dxgi_dev->GetAdapter(&adapter);
        adapter->GetParent(IID_PPV_ARGS(&factory));

        DXGI_SWAP_CHAIN_DESC1 scd{};
        scd.Width = px_w;
        scd.Height = px_h;
        scd.Format = DXGI_FORMAT_B8G8R8A8_UNORM;
        scd.SampleDesc.Count = 1;
        scd.BufferUsage = DXGI_USAGE_RENDER_TARGET_OUTPUT;
        scd.BufferCount = 2;
        scd.SwapEffect = DXGI_SWAP_EFFECT_FLIP_SEQUENTIAL;
        scd.AlphaMode = DXGI_ALPHA_MODE_PREMULTIPLIED;
        if (FAILED(factory->CreateSwapChainForComposition(dev.Get(), &scd, nullptr, &swapchain))) {
            return false;
        }

        if (FAILED(DCompositionCreateDevice(dxgi_dev.Get(), IID_PPV_ARGS(&dcomp_dev)))) return false;
        if (FAILED(dcomp_dev->CreateTargetForHwnd(hwnd, TRUE, &dcomp_target))) return false;
        if (FAILED(dcomp_dev->CreateVisual(&dcomp_visual))) return false;
        dcomp_visual->SetContent(swapchain.Get());
        dcomp_target->SetRoot(dcomp_visual.Get());
        dcomp_dev->Commit();

        D2D1CreateFactory(D2D1_FACTORY_TYPE_SINGLE_THREADED, IID_PPV_ARGS(&d2d_factory));
        DWriteCreateFactory(DWRITE_FACTORY_TYPE_SHARED, __uuidof(IDWriteFactory),
                            reinterpret_cast<IUnknown**>(dwrite_factory.GetAddressOf()));

        if (!create_pipelines()) return false;
        recreate_targets();
        return true;
    }

    ComPtr<ID3DBlob> compile_hlsl(const char* entry, const char* target) {
        ComPtr<ID3DBlob> blob, err;
        HRESULT hr = D3DCompile(HLSL_SHADERS_SOURCE, std::strlen(HLSL_SHADERS_SOURCE), "shaders.hlsl",
                                nullptr, nullptr, entry, target, D3DCOMPILE_OPTIMIZATION_LEVEL3, 0, &blob, &err);
        if (FAILED(hr)) {
            if (err) std::fprintf(stderr, "[antigravity-pet] HLSL %s error: %s\n", entry, (const char*)err->GetBufferPointer());
            return nullptr;
        }
        return blob;
    }

    bool create_pipelines() {
        auto b_vsp = compile_hlsl("vs_prism", "vs_5_0");
        auto b_psp = compile_hlsl("ps_prism", "ps_5_0");
        auto b_vsf = compile_hlsl("vs_ferro", "vs_5_0");
        auto b_psf = compile_hlsl("ps_ferro", "ps_5_0");
        auto b_vsm = compile_hlsl("vs_mobius", "vs_5_0");
        auto b_psm = compile_hlsl("ps_mobius", "ps_5_0");
        auto b_vsfull = compile_hlsl("vs_fullscreen", "vs_5_0");
        auto b_psamb = compile_hlsl("ps_ambient", "ps_5_0");
        auto b_vso = compile_hlsl("vs_orbiter", "vs_5_0");
        auto b_pso = compile_hlsl("ps_orbiter", "ps_5_0");
        auto b_vsb = compile_hlsl("vs_bubble", "vs_5_0");
        auto b_psb = compile_hlsl("ps_bubble", "ps_5_0");
        auto b_pspix = compile_hlsl("ps_pixel2d", "ps_5_0");
        if (!b_vsp || !b_psp || !b_vsf || !b_psf || !b_vsm || !b_psm ||
            !b_vsfull || !b_psamb || !b_vso || !b_pso || !b_vsb || !b_psb || !b_pspix) return false;

        dev->CreateVertexShader(b_vsp->GetBufferPointer(), b_vsp->GetBufferSize(), nullptr, &vs_prism);
        dev->CreatePixelShader(b_psp->GetBufferPointer(), b_psp->GetBufferSize(), nullptr, &ps_prism);
        dev->CreateVertexShader(b_vsf->GetBufferPointer(), b_vsf->GetBufferSize(), nullptr, &vs_ferro);
        dev->CreatePixelShader(b_psf->GetBufferPointer(), b_psf->GetBufferSize(), nullptr, &ps_ferro);
        dev->CreateVertexShader(b_vsm->GetBufferPointer(), b_vsm->GetBufferSize(), nullptr, &vs_mobius);
        dev->CreatePixelShader(b_psm->GetBufferPointer(), b_psm->GetBufferSize(), nullptr, &ps_mobius);
        dev->CreateVertexShader(b_vsfull->GetBufferPointer(), b_vsfull->GetBufferSize(), nullptr, &vs_full);
        dev->CreatePixelShader(b_psamb->GetBufferPointer(), b_psamb->GetBufferSize(), nullptr, &ps_amb);
        dev->CreateVertexShader(b_vso->GetBufferPointer(), b_vso->GetBufferSize(), nullptr, &vs_orb);
        dev->CreatePixelShader(b_pso->GetBufferPointer(), b_pso->GetBufferSize(), nullptr, &ps_orb);
        dev->CreateVertexShader(b_vsb->GetBufferPointer(), b_vsb->GetBufferSize(), nullptr, &vs_bub);
        dev->CreatePixelShader(b_psb->GetBufferPointer(), b_psb->GetBufferSize(), nullptr, &ps_bub);
        dev->CreatePixelShader(b_pspix->GetBufferPointer(), b_pspix->GetBufferSize(), nullptr, &ps_pix);

        D3D11_INPUT_ELEMENT_DESC mesh_desc[] = {
            {"POSITION", 0, DXGI_FORMAT_R32G32B32_FLOAT,    0,  0, D3D11_INPUT_PER_VERTEX_DATA, 0},
            {"NORMAL",   0, DXGI_FORMAT_R32G32B32_FLOAT,    0, 16, D3D11_INPUT_PER_VERTEX_DATA, 0},
            {"TEXCOORD", 0, DXGI_FORMAT_R32G32B32A32_FLOAT, 0, 32, D3D11_INPUT_PER_VERTEX_DATA, 0},
        };
        dev->CreateInputLayout(mesh_desc, 3, b_vsp->GetBufferPointer(), b_vsp->GetBufferSize(), &mesh_il);

        D3D11_INPUT_ELEMENT_DESC orb_desc[] = {
            {"TEXCOORD", 0, DXGI_FORMAT_R32G32B32A32_FLOAT, 0,  0, D3D11_INPUT_PER_INSTANCE_DATA, 1},
            {"TEXCOORD", 1, DXGI_FORMAT_R32G32B32A32_FLOAT, 0, 16, D3D11_INPUT_PER_INSTANCE_DATA, 1},
            {"TEXCOORD", 2, DXGI_FORMAT_R32G32B32A32_FLOAT, 0, 32, D3D11_INPUT_PER_INSTANCE_DATA, 1},
        };
        dev->CreateInputLayout(orb_desc, 3, b_vso->GetBufferPointer(), b_vso->GetBufferSize(), &orb_il);

        auto make_cb = [&](UINT bytes) {
            D3D11_BUFFER_DESC bd{};
            bd.ByteWidth = (bytes + 15u) & ~15u;
            bd.Usage = D3D11_USAGE_DYNAMIC;
            bd.BindFlags = D3D11_BIND_CONSTANT_BUFFER;
            bd.CPUAccessFlags = D3D11_CPU_ACCESS_WRITE;
            ComPtr<ID3D11Buffer> b;
            dev->CreateBuffer(&bd, nullptr, &b);
            return b;
        };
        pet_cb = make_cb(sizeof(PetUniforms));
        amb_cb = make_cb(sizeof(AmbientUniforms));
        bub_cb = make_cb(sizeof(BubbleCB));
        pix_cb = make_cb(sizeof(PixelUniforms));

        D3D11_BUFFER_DESC obd{};
        obd.ByteWidth = sizeof(OrbiterInstance) * 10;
        obd.Usage = D3D11_USAGE_DYNAMIC;
        obd.BindFlags = D3D11_BIND_VERTEX_BUFFER;
        obd.CPUAccessFlags = D3D11_CPU_ACCESS_WRITE;
        dev->CreateBuffer(&obd, nullptr, &orb_vb);

        D3D11_BLEND_DESC blend{};
        blend.RenderTarget[0].BlendEnable = TRUE;
        blend.RenderTarget[0].SrcBlend = D3D11_BLEND_ONE;
        blend.RenderTarget[0].DestBlend = D3D11_BLEND_INV_SRC_ALPHA;
        blend.RenderTarget[0].BlendOp = D3D11_BLEND_OP_ADD;
        blend.RenderTarget[0].SrcBlendAlpha = D3D11_BLEND_ONE;
        blend.RenderTarget[0].DestBlendAlpha = D3D11_BLEND_INV_SRC_ALPHA;
        blend.RenderTarget[0].BlendOpAlpha = D3D11_BLEND_OP_ADD;
        blend.RenderTarget[0].RenderTargetWriteMask = D3D11_COLOR_WRITE_ENABLE_ALL;
        dev->CreateBlendState(&blend, &premul_blend);

        D3D11_DEPTH_STENCIL_DESC dsd{};
        dsd.DepthEnable = TRUE;
        dsd.DepthWriteMask = D3D11_DEPTH_WRITE_MASK_ALL;
        dsd.DepthFunc = D3D11_COMPARISON_LESS;
        dev->CreateDepthStencilState(&dsd, &depth_write_state);
        dsd.DepthEnable = FALSE;
        dsd.DepthWriteMask = D3D11_DEPTH_WRITE_MASK_ZERO;
        dev->CreateDepthStencilState(&dsd, &depth_none_state);

        // FrontCounterClockwise = TRUE so CCW meshes match WebGL2 & macOS Metal 1:1!
        D3D11_RASTERIZER_DESC rsd{};
        rsd.FillMode = D3D11_FILL_SOLID;
        rsd.FrontCounterClockwise = TRUE;
        rsd.MultisampleEnable = TRUE;
        rsd.CullMode = D3D11_CULL_NONE;
        dev->CreateRasterizerState(&rsd, &rs_none_ccw);
        rsd.CullMode = D3D11_CULL_BACK;
        dev->CreateRasterizerState(&rsd, &rs_back_ccw);

        D3D11_SAMPLER_DESC sd{};
        sd.Filter = D3D11_FILTER_MIN_MAG_MIP_LINEAR;
        sd.AddressU = sd.AddressV = sd.AddressW = D3D11_TEXTURE_ADDRESS_CLAMP;
        dev->CreateSamplerState(&sd, &bub_sampler);
        return true;
    }

    void recreate_targets() {
        msaa_rtv.Reset();
        msaa_tex.Reset();
        depth_dsv.Reset();
        swapchain->ResizeBuffers(2, px_w, px_h, DXGI_FORMAT_B8G8R8A8_UNORM, 0);

        D3D11_TEXTURE2D_DESC td{};
        td.Width = px_w; td.Height = px_h;
        td.MipLevels = 1; td.ArraySize = 1;
        td.Format = DXGI_FORMAT_B8G8R8A8_UNORM;
        td.SampleDesc.Count = 4;
        td.Usage = D3D11_USAGE_DEFAULT;
        td.BindFlags = D3D11_BIND_RENDER_TARGET;
        dev->CreateTexture2D(&td, nullptr, &msaa_tex);
        dev->CreateRenderTargetView(msaa_tex.Get(), nullptr, &msaa_rtv);

        td.Format = DXGI_FORMAT_D32_FLOAT;
        td.BindFlags = D3D11_BIND_DEPTH_STENCIL;
        ComPtr<ID3D11Texture2D> dtex;
        dev->CreateTexture2D(&td, nullptr, &dtex);
        dev->CreateDepthStencilView(dtex.Get(), nullptr, &depth_dsv);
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
        D3D11_BUFFER_DESC vbd{};
        vbd.ByteWidth = static_cast<UINT>(md.vertices.size() * sizeof(MeshVertex));
        vbd.Usage = D3D11_USAGE_IMMUTABLE;
        vbd.BindFlags = D3D11_BIND_VERTEX_BUFFER;
        D3D11_SUBRESOURCE_DATA vsd{md.vertices.data(), 0, 0};
        dev->CreateBuffer(&vbd, &vsd, &gm.vb);

        D3D11_BUFFER_DESC ibd{};
        ibd.ByteWidth = static_cast<UINT>(md.indices.size() * sizeof(uint32_t));
        ibd.Usage = D3D11_USAGE_IMMUTABLE;
        ibd.BindFlags = D3D11_BIND_INDEX_BUFFER;
        D3D11_SUBRESOURCE_DATA isd{md.indices.data(), 0, 0};
        dev->CreateBuffer(&ibd, &isd, &gm.ib);
        gm.index_count = static_cast<UINT>(md.indices.size());
        gm.tris = md.triangle_count();
        return meshes.emplace(key, std::move(gm)).first->second;
    }

    void ensure_bubble_texture(const std::optional<BubbleSpec>& spec) {
        if (!spec) { cached_bubble.reset(); bub_srv.Reset(); return; }
        if (cached_bubble && *cached_bubble == *spec && bub_srv) return;
        cached_bubble = spec;

        float scale = static_cast<float>(dpi) / 96.0f;
        std::wstring wtext = utf8_to_wide(spec->text);
        ComPtr<IDWriteTextFormat> fmt;
        dwrite_factory->CreateTextFormat(
            L"Microsoft YaHei UI", nullptr, DWRITE_FONT_WEIGHT_SEMI_BOLD,
            DWRITE_FONT_STYLE_NORMAL, DWRITE_FONT_STRETCH_NORMAL, 10.5f * scale, L"zh-CN", &fmt);
        fmt->SetTextAlignment(DWRITE_TEXT_ALIGNMENT_CENTER);
        fmt->SetParagraphAlignment(DWRITE_PARAGRAPH_ALIGNMENT_CENTER);

        ComPtr<IDWriteTextLayout> layout;
        float max_w = std::max(40.0f, static_cast<float>(px_w) - 16.0f * scale);
        dwrite_factory->CreateTextLayout(wtext.c_str(), static_cast<UINT32>(wtext.size()), fmt.Get(), max_w, 36.0f * scale, &layout);
        DWRITE_TEXT_METRICS tm{};
        layout->GetMetrics(&tm);

        float pad_x = 9.0f * scale, pad_y = 4.5f * scale, margin = 4.0f * scale;
        int tw = std::min(px_w, static_cast<int>(std::ceil(tm.width + (pad_x + margin) * 2.0f)));
        int th = static_cast<int>(std::ceil(tm.height + (pad_y + margin) * 2.0f));
        bub_w = std::max(24, tw);
        bub_h = std::max(18, th);

        D3D11_TEXTURE2D_DESC td{};
        td.Width = bub_w; td.Height = bub_h; td.MipLevels = 1; td.ArraySize = 1;
        td.Format = DXGI_FORMAT_B8G8R8A8_UNORM;
        td.SampleDesc.Count = 1;
        td.Usage = D3D11_USAGE_DEFAULT;
        td.BindFlags = D3D11_BIND_RENDER_TARGET | D3D11_BIND_SHADER_RESOURCE;
        ComPtr<ID3D11Texture2D> btex;
        dev->CreateTexture2D(&td, nullptr, &btex);

        ComPtr<IDXGISurface> surf;
        btex.As(&surf);
        D2D1_RENDER_TARGET_PROPERTIES rtp = D2D1::RenderTargetProperties(
            D2D1_RENDER_TARGET_TYPE_DEFAULT,
            D2D1::PixelFormat(DXGI_FORMAT_B8G8R8A8_UNORM, D2D1_ALPHA_MODE_PREMULTIPLIED));
        ComPtr<ID2D1RenderTarget> rt;
        d2d_factory->CreateDxgiSurfaceRenderTarget(surf.Get(), &rtp, &rt);

        auto rgba = [](float r, float g, float b, float a) { return D2D1::ColorF(r, g, b, a); };
        D2D1_COLOR_F bg = spec->dark ? rgba(0.09f, 0.11f, 0.15f, 0.95f) : rgba(1, 1, 1, 0.95f);
        D2D1_COLOR_F bd = spec->dark ? rgba(0.27f, 0.32f, 0.42f, 0.95f) : rgba(0.82f, 0.86f, 0.92f, 0.95f);
        D2D1_COLOR_F fg = spec->dark ? rgba(0.93f, 0.95f, 0.99f, 1.0f)  : rgba(0.09f, 0.13f, 0.20f, 1.0f);
        if (spec->tone == BubbleTone::Attention) {
            bg = spec->dark ? rgba(0.16f, 0.12f, 0.06f, 0.96f) : rgba(1.0f, 0.98f, 0.93f, 0.96f);
            bd = spec->dark ? rgba(0.96f, 0.62f, 0.04f, 0.92f) : rgba(0.85f, 0.47f, 0.02f, 0.90f);
            fg = spec->dark ? rgba(0.99f, 0.88f, 0.28f, 1.0f)  : rgba(0.57f, 0.25f, 0.05f, 1.0f);
        } else if (spec->tone == BubbleTone::Celebrate) {
            bg = spec->dark ? rgba(0.06f, 0.17f, 0.12f, 0.96f) : rgba(0.93f, 0.99f, 0.96f, 0.96f);
            bd = spec->dark ? rgba(0.20f, 0.83f, 0.60f, 0.92f) : rgba(0.05f, 0.65f, 0.42f, 0.90f);
            fg = spec->dark ? rgba(0.65f, 0.95f, 0.82f, 1.0f)  : rgba(0.03f, 0.40f, 0.26f, 1.0f);
        } else if (spec->tone == BubbleTone::Error) {
            bg = spec->dark ? rgba(0.19f, 0.08f, 0.09f, 0.96f) : rgba(1.0f, 0.95f, 0.95f, 0.96f);
            bd = spec->dark ? rgba(0.97f, 0.44f, 0.44f, 0.92f) : rgba(0.86f, 0.15f, 0.15f, 0.90f);
            fg = spec->dark ? rgba(1.0f, 0.79f, 0.79f, 1.0f)   : rgba(0.60f, 0.11f, 0.11f, 1.0f);
        }

        ComPtr<ID2D1SolidColorBrush> br_bg, br_bd, br_fg;
        rt->CreateSolidColorBrush(bg, &br_bg);
        rt->CreateSolidColorBrush(bd, &br_bd);
        rt->CreateSolidColorBrush(fg, &br_fg);

        rt->BeginDraw();
        rt->Clear(D2D1::ColorF(0, 0, 0, 0));
        float pill_h = static_cast<float>(bub_h) - margin * 2.0f;
        D2D1_ROUNDED_RECT rr = D2D1::RoundedRect(
            D2D1::RectF(margin, margin, static_cast<float>(bub_w) - margin, static_cast<float>(bub_h) - margin),
            pill_h * 0.5f, pill_h * 0.5f);
        rt->FillRoundedRectangle(rr, br_bg.Get());
        rt->DrawRoundedRectangle(rr, br_bd.Get(), (spec->tone == BubbleTone::Normal ? 1.0f : 1.4f) * scale);
        rt->DrawText(wtext.c_str(), static_cast<UINT32>(wtext.size()), fmt.Get(),
                     D2D1::RectF(margin, margin, static_cast<float>(bub_w) - margin, static_cast<float>(bub_h) - margin),
                     br_fg.Get());
        rt->EndDraw();

        bub_srv.Reset();
        dev->CreateShaderResourceView(btex.Get(), nullptr, &bub_srv);
    }

    template <typename T>
    void upload_buf(ID3D11Buffer* buf, const T* data, size_t count = 1) {
        D3D11_MAPPED_SUBRESOURCE ms{};
        if (SUCCEEDED(ctx->Map(buf, 0, D3D11_MAP_WRITE_DISCARD, 0, &ms))) {
            std::memcpy(ms.pData, data, sizeof(T) * count);
            ctx->Unmap(buf, 0);
        }
    }

    void render_frame() {
        auto now = std::chrono::steady_clock::now();
        float dt = std::min(0.05f, std::chrono::duration<float>(now - last_frame).count());
        last_frame = now;
        state.step(dt);

        float aspect = std::max(0.2f, static_cast<float>(px_w) / static_cast<float>(px_h));
        AmbientUniforms amb_u{};
        PetUniforms pet_u{};
        PixelUniforms pix_u{};
        state.build_frame_uniforms(aspect, PET_CENTER_NDC_Y, true, amb_u, pet_u, &pix_u);
        state.compute_orbiters(aspect, PET_CENTER_NDC_Y, back_insts, front_insts);
        float morph = state.eased_pixel_morph();

        upload_buf(amb_cb.Get(), &amb_u);
        if (morph < 0.999f) upload_buf(pet_cb.Get(), &pet_u);
        if (morph > 0.001f) upload_buf(pix_cb.Get(), &pix_u);
        ensure_bubble_texture(state.active_bubble());

        const float clear[4] = {0, 0, 0, 0};
        ctx->ClearRenderTargetView(msaa_rtv.Get(), clear);
        ctx->ClearDepthStencilView(depth_dsv.Get(), D3D11_CLEAR_DEPTH, 1.0f, 0);

        D3D11_VIEWPORT vp{0, 0, static_cast<float>(px_w), static_cast<float>(px_h), 0, 1};
        ctx->RSSetViewports(1, &vp);
        ID3D11RenderTargetView* rtv = msaa_rtv.Get();
        ctx->OMSetRenderTargets(1, &rtv, depth_dsv.Get());
        ctx->OMSetBlendState(premul_blend.Get(), nullptr, 0xFFFFFFFF);
        ctx->IASetPrimitiveTopology(D3D11_PRIMITIVE_TOPOLOGY_TRIANGLELIST);

        // Pass 1: Ambient shadow & rings
        ctx->OMSetDepthStencilState(depth_none_state.Get(), 0);
        ctx->RSSetState(rs_none_ccw.Get());
        ctx->IASetInputLayout(nullptr);
        ctx->VSSetShader(vs_full.Get(), nullptr, 0);
        ctx->PSSetShader(ps_amb.Get(), nullptr, 0);
        ID3D11Buffer* amb_b = amb_cb.Get();
        ctx->PSSetConstantBuffers(1, 1, &amb_b);
        ctx->Draw(6, 0);

        auto draw_orbiters = [&](const std::vector<OrbiterInstance>& list) {
            if (list.empty()) return;
            upload_buf(orb_vb.Get(), list.data(), list.size());
            UINT stride = sizeof(OrbiterInstance), off = 0;
            ID3D11Buffer* vb = orb_vb.Get();
            ctx->IASetInputLayout(orb_il.Get());
            ctx->IASetVertexBuffers(0, 1, &vb, &stride, &off);
            ctx->VSSetShader(vs_orb.Get(), nullptr, 0);
            ctx->PSSetShader(ps_orb.Get(), nullptr, 0);
            ctx->DrawInstanced(6, static_cast<UINT>(list.size()), 0, 0);
        };

        // Pass 2: Back orbiters
        draw_orbiters(back_insts);

        // Pass 3a: Active 3D Pet (SKIPPED in steady Battery 2D Pixel mode for ultra-low power!)
        if (morph < 0.999f) {
            const auto& mesh = get_mesh(state.pet, state.power_tier == PowerTier::Ac || morph < 0.999f);
            ctx->OMSetDepthStencilState(depth_write_state.Get(), 0);
            ctx->RSSetState(state.pet == PetId::Ferro ? rs_back_ccw.Get() : rs_none_ccw.Get());
            ctx->IASetInputLayout(mesh_il.Get());
            UINT stride = sizeof(MeshVertex), off = 0;
            ID3D11Buffer* mv = mesh.vb.Get();
            ctx->IASetVertexBuffers(0, 1, &mv, &stride, &off);
            ctx->IASetIndexBuffer(mesh.ib.Get(), DXGI_FORMAT_R32_UINT, 0);
            ID3D11Buffer* pcb = pet_cb.Get();
            ctx->VSSetConstantBuffers(0, 1, &pcb);
            ctx->PSSetConstantBuffers(0, 1, &pcb);
            if (state.pet == PetId::Prism) { ctx->VSSetShader(vs_prism.Get(), nullptr, 0); ctx->PSSetShader(ps_prism.Get(), nullptr, 0); }
            else if (state.pet == PetId::Ferro) { ctx->VSSetShader(vs_ferro.Get(), nullptr, 0); ctx->PSSetShader(ps_ferro.Get(), nullptr, 0); }
            else { ctx->VSSetShader(vs_mobius.Get(), nullptr, 0); ctx->PSSetShader(ps_mobius.Get(), nullptr, 0); }
            ctx->DrawIndexed(mesh.index_count, 0, 0);
        }

        // Pass 3b: Ultra-low-power 2D Pixel Art Sprite (+ Scanline during 3D <-> 2D morph)
        if (morph > 0.001f) {
            ctx->OMSetDepthStencilState(depth_none_state.Get(), 0);
            ctx->RSSetState(rs_none_ccw.Get());
            ctx->IASetInputLayout(nullptr);
            ctx->VSSetShader(vs_full.Get(), nullptr, 0);
            ctx->PSSetShader(ps_pix.Get(), nullptr, 0);
            ID3D11Buffer* pix_b = pix_cb.Get();
            ctx->PSSetConstantBuffers(3, 1, &pix_b);
            ctx->Draw(6, 0);
        }

        // Pass 4: Front orbiters
        ctx->OMSetDepthStencilState(depth_none_state.Get(), 0);
        ctx->RSSetState(rs_none_ccw.Get());
        draw_orbiters(front_insts);

        // Pass 5: Cached DirectWrite Bubble Pill
        if (bub_srv) {
            float bw_ndc = (static_cast<float>(bub_w) / static_cast<float>(px_w)) * 2.0f;
            float bh_ndc = (static_cast<float>(bub_h) / static_cast<float>(px_h)) * 2.0f;
            float top = 0.98f, bot = top - bh_ndc, hw = std::min(0.98f, bw_ndc * 0.5f);
            BubbleCB bcb{{-hw, bot, hw, top}, {1, 0, 0, 0}};
            upload_buf(bub_cb.Get(), &bcb);
            ID3D11Buffer* bcb_p = bub_cb.Get();
            ID3D11ShaderResourceView* srv = bub_srv.Get();
            ID3D11SamplerState* smp = bub_sampler.Get();
            ctx->IASetInputLayout(nullptr);
            ctx->VSSetShader(vs_bub.Get(), nullptr, 0);
            ctx->PSSetShader(ps_bub.Get(), nullptr, 0);
            ctx->VSSetConstantBuffers(2, 1, &bcb_p);
            ctx->PSSetConstantBuffers(2, 1, &bcb_p);
            ctx->PSSetShaderResources(0, 1, &srv);
            ctx->PSSetSamplers(0, 1, &smp);
            ctx->Draw(6, 0);
        }

        // Resolve 4x MSAA -> SwapChain backbuffer & present
        ComPtr<ID3D11Texture2D> back;
        swapchain->GetBuffer(0, IID_PPV_ARGS(&back));
        ctx->ResolveSubresource(back.Get(), 0, msaa_tex.Get(), 0, DXGI_FORMAT_B8G8R8A8_UNORM);
        swapchain->Present(1, 0);
    }

    void refresh_display_hz() {
        HMONITOR mon = MonitorFromWindow(hwnd, MONITOR_DEFAULTTONEAREST);
        MONITORINFOEXW mi{};
        mi.cbSize = sizeof(mi);
        if (GetMonitorInfoW(mon, &mi)) {
            DEVMODEW dm{};
            dm.dmSize = sizeof(dm);
            if (EnumDisplaySettingsW(mi.szDevice, ENUM_CURRENT_SETTINGS, &dm) && dm.dmDisplayFrequency >= 48) {
                state.display_hz = static_cast<int>(dm.dmDisplayFrequency);
            }
        }
    }

    void wake() {
        last_frame = std::chrono::steady_clock::now();
        render_frame();
        update_timer();
    }

    void update_timer() {
        if (state.can_zero_draw_sleep()) {
            if (animating) { KillTimer(hwnd, TIMER_FRAME); animating = false; }
            return;
        }
        int fps = std::max(12, state.target_fps());
        UINT ms = std::max<UINT>(1, static_cast<UINT>(1000 / fps));
        SetTimer(hwnd, TIMER_FRAME, ms, nullptr);
        animating = true;
    }

    void apply_size(int idx) {
        state.size_idx = std::clamp(idx, 0, static_cast<int>(SIZE_PRESETS.size()) - 1);
        float s = static_cast<float>(dpi) / 96.0f;
        int nw = static_cast<int>(std::round(SIZE_PRESETS[state.size_idx].w * s));
        int nh = static_cast<int>(std::round(SIZE_PRESETS[state.size_idx].h * s));
        RECT rc{}; GetWindowRect(hwnd, &rc);
        int cx = (rc.left + rc.right) / 2, cy = (rc.top + rc.bottom) / 2;
        px_w = nw; px_h = nh;
        SetWindowPos(hwnd, HWND_TOPMOST, cx - nw / 2, cy - nh / 2, nw, nh, SWP_NOACTIVATE);
        recreate_targets();
        state.show_temp_bubble(SIZE_PRESETS[state.size_idx].label, 1.3f);
        wake();
    }

    void show_context_menu(POINT screen_pt) {
        HMENU m = CreatePopupMenu();
        AppendMenuW(m, state.pet == PetId::Prism  ? MF_CHECKED : 0, ID_PET_PRISM,  L"星拱灵");
        AppendMenuW(m, state.pet == PetId::Ferro  ? MF_CHECKED : 0, ID_PET_FERRO,  L"流光灵珠");
        AppendMenuW(m, state.pet == PetId::Mobius ? MF_CHECKED : 0, ID_PET_MOBIUS, L"莫比乌斯环");
        AppendMenuW(m, MF_SEPARATOR, 0, nullptr);

        HMENU sz = CreatePopupMenu();
        AppendMenuW(sz, state.size_idx == 0 ? MF_CHECKED : 0, ID_SZ_0, L"小尺寸");
        AppendMenuW(sz, state.size_idx == 1 ? MF_CHECKED : 0, ID_SZ_1, L"标准尺寸");
        AppendMenuW(sz, state.size_idx == 2 ? MF_CHECKED : 0, ID_SZ_2, L"大尺寸");
        AppendMenuW(m, MF_POPUP, reinterpret_cast<UINT_PTR>(sz), L"桌宠尺寸");

        HMENU pm = CreatePopupMenu();
        AppendMenuW(pm, !state.power_manual ? MF_CHECKED : 0, ID_POWER_AUTO,
            state.power_tier == PowerTier::Ac ? L"跟随系统（当前 3D）" : L"跟随系统（当前 2D）");
        AppendMenuW(pm, (state.power_manual && state.power_tier == PowerTier::Ac) ? MF_CHECKED : 0, ID_POWER_3D, L"3D 光影模式");
        AppendMenuW(pm, (state.power_manual && state.power_tier == PowerTier::Battery) ? MF_CHECKED : 0, ID_POWER_2D, L"2D 像素省电");
        AppendMenuW(m, MF_POPUP, reinterpret_cast<UINT_PTR>(pm), L"渲染模式");
        if (state.pet == PetId::Prism) AppendMenuW(m, 0, ID_FLIP_ANGLE, L"切换 侧视角 ↔ Gemini 视角");
        AppendMenuW(m, MF_SEPARATOR, 0, nullptr);
        AppendMenuW(m, 0, ID_OPEN_HOST, L"打开 Antigravity");
        AppendMenuW(m, 0, ID_QUIT, L"退出桌宠");

        SetForegroundWindow(hwnd);
        UINT cmd = TrackPopupMenu(m, TPM_RETURNCMD | TPM_RIGHTBUTTON, screen_pt.x, screen_pt.y, 0, hwnd, nullptr);
        DestroyMenu(m);

        switch (cmd) {
            case ID_PET_PRISM:
                state.pet = PetId::Prism;
                state.show_temp_bubble("星拱灵", 1.4f);
                std::printf("{\"event\":\"pet_changed\",\"pet\":\"prism\"}\n");
                std::fflush(stdout);
                break;
            case ID_PET_FERRO:
                state.pet = PetId::Ferro;
                state.show_temp_bubble("流光灵珠", 1.4f);
                std::printf("{\"event\":\"pet_changed\",\"pet\":\"ferro\"}\n");
                std::fflush(stdout);
                break;
            case ID_PET_MOBIUS:
                state.pet = PetId::Mobius;
                state.show_temp_bubble("莫比乌斯环", 1.4f);
                std::printf("{\"event\":\"pet_changed\",\"pet\":\"mobius\"}\n");
                std::fflush(stdout);
                break;
            case ID_SZ_0:       apply_size(0); return;
            case ID_SZ_1:       apply_size(1); return;
            case ID_SZ_2:       apply_size(2); return;
            case ID_POWER_AUTO:
                state.power_manual = false;
                state.power_tier = detect_win_on_battery() ? PowerTier::Battery : PowerTier::Ac;
                state.show_temp_bubble(state.power_tier == PowerTier::Ac ? "跟随系统 · 3D光影" : "跟随系统 · 像素2D", 1.8f);
                std::printf("{\"event\":\"power_changed\",\"tier\":\"%s\",\"mode\":\"auto\",\"manual\":false}\n", state.power_tier == PowerTier::Ac ? "ac" : "battery");
                std::fflush(stdout);
                break;
            case ID_POWER_3D:
                state.power_manual = true;
                state.power_tier = PowerTier::Ac;
                state.show_temp_bubble("3D 光影模式", 1.8f);
                std::printf("{\"event\":\"power_changed\",\"tier\":\"ac\",\"mode\":\"ac\",\"manual\":true}\n");
                std::fflush(stdout);
                break;
            case ID_POWER_2D:
                state.power_manual = true;
                state.power_tier = PowerTier::Battery;
                state.show_temp_bubble("2D 像素省电", 1.8f);
                std::printf("{\"event\":\"power_changed\",\"tier\":\"battery\",\"mode\":\"battery\",\"manual\":true}\n");
                std::fflush(stdout);
                break;
            case ID_FLIP_ANGLE:
                state.set_angle_preset(state.angle_preset == AnglePreset::Gemini ? AnglePreset::Paws : AnglePreset::Gemini);
                state.show_temp_bubble(state.angle_preset == AnglePreset::Gemini ? "Gemini 四角星" : "侧视角", 1.6f);
                break;
            case ID_OPEN_HOST:
                std::printf("{\"event\":\"activate_host\",\"reason\":\"menu\"}\n");
                std::fflush(stdout);
                activate_antigravity_win();
                return;
            case ID_QUIT:
                std::printf("{\"event\":\"user_quit\"}\n");
                std::fflush(stdout);
                PostQuitMessage(0);
                return;
            default: return;
        }
        wake();
    }
};

static LRESULT CALLBACK WndProc(HWND hwnd, UINT msg, WPARAM wp, LPARAM lp) {
    auto* app = reinterpret_cast<WinPetApp*>(GetWindowLongPtrW(hwnd, GWLP_USERDATA));
    if (msg == WM_NCCREATE) {
        auto* cs = reinterpret_cast<CREATESTRUCTW*>(lp);
        SetWindowLongPtrW(hwnd, GWLP_USERDATA, reinterpret_cast<LONG_PTR>(cs->lpCreateParams));
        return TRUE;
    }
    if (!app) return DefWindowProcW(hwnd, msg, wp, lp);

    switch (msg) {
        case WM_NCHITTEST: {
            POINT pt{GET_X_LPARAM(lp), GET_Y_LPARAM(lp)};
            ScreenToClient(hwnd, &pt);
            // Click-through empty transparent corners; capture hits only on pet circle or visible bubble!
            if (app->bub_srv && pt.y <= app->bub_h + 10) return HTCLIENT;
            float cx = app->px_w * 0.5f, cy = app->px_h * 0.58f;
            float r = std::min(app->px_w, app->px_h) * 0.39f;
            float dx = pt.x - cx, dy = pt.y - cy;
            return (dx * dx + dy * dy <= r * r) ? HTCLIENT : HTTRANSPARENT;
        }
        case WM_TIMER:
            if (wp == TIMER_FRAME) {
                if (app->state.can_zero_draw_sleep()) {
                    app->state.rot_x = app->state.target_rot_x;
                    app->state.rot_y = app->state.target_rot_y;
                    app->render_frame();
                    KillTimer(hwnd, TIMER_FRAME);
                    app->animating = false;
                } else {
                    app->render_frame();
                    app->update_timer();
                }
            }
            return 0;
        case WM_POWERBROADCAST:
            if (wp == PBT_APMPOWERSTATUSCHANGE && !app->state.power_manual) {
                PowerTier next = detect_win_on_battery() ? PowerTier::Battery : PowerTier::Ac;
                if (next != app->state.power_tier) {
                    app->state.power_tier = next;
                    std::printf("{\"event\":\"power_changed\",\"tier\":\"%s\"}\n", next == PowerTier::Ac ? "ac" : "battery");
                    std::fflush(stdout);
                    app->state.show_temp_bubble(next == PowerTier::Ac ? "外接·3D光影" : "离电·像素2D", 1.8f);
                    app->wake();
                }
            }
            return TRUE;
        case WM_DPICHANGED:
            app->dpi = HIWORD(wp);
            app->refresh_display_hz();
            app->apply_size(app->state.size_idx);
            return 0;
        case WM_WINDOWPOSCHANGED:
            app->refresh_display_hz();
            return DefWindowProcW(hwnd, msg, wp, lp);
        case WM_LBUTTONDOWN:
            app->down_pt = {GET_X_LPARAM(lp), GET_Y_LPARAM(lp)};
            app->last_pt = app->down_pt;
            if (GetKeyState(VK_MENU) < 0) {
                app->state.dragging_orbit = true;
                SetCapture(hwnd);
                app->wake();
            } else {
                app->left_down = true;
                SetCapture(hwnd);
            }
            return 0;
        case WM_MOUSEMOVE: {
            POINT cur{GET_X_LPARAM(lp), GET_Y_LPARAM(lp)};
            if (app->state.dragging_orbit) {
                float dx = static_cast<float>(cur.x - app->last_pt.x);
                float dy = static_cast<float>(cur.y - app->last_pt.y);
                app->last_pt = cur;
                app->state.auto_orbit = false;
                app->state.target_rot_y += dx * 0.014f;
                app->state.target_rot_x += dy * 0.014f;
                app->state.rot_y = app->state.target_rot_y;
                app->state.rot_x = app->state.target_rot_x;
                app->wake();
            } else if (app->left_down && std::hypot(cur.x - app->down_pt.x, cur.y - app->down_pt.y) > 4.0) {
                app->left_down = false;
                ReleaseCapture();
                SendMessageW(hwnd, WM_NCLBUTTONDOWN, HTCAPTION, 0);
            } else if (app->right_down && !app->right_dragged && std::hypot(cur.x - app->down_pt.x, cur.y - app->down_pt.y) > 4.0) {
                app->right_dragged = true;
                app->state.dragging_orbit = true;
                app->wake();
            }
            return 0;
        }
        case WM_LBUTTONUP:
            ReleaseCapture();
            if (app->state.dragging_orbit) {
                app->state.dragging_orbit = false;
            } else if (app->left_down) {
                app->left_down = false;
                ULONGLONG now = GetTickCount64();
                bool dbl = (now - app->last_click_ms) < 320;
                app->last_click_ms = now;
                if (dbl && app->state.pet == PetId::Prism) {
                    AnglePreset next = (app->state.angle_preset == AnglePreset::Gemini) ? AnglePreset::Paws : AnglePreset::Gemini;
                    app->state.set_angle_preset(next);
                    app->state.show_temp_bubble(next == AnglePreset::Gemini ? "Gemini 四角星" : "侧视角", 1.6f);
                } else if (is_persistent_bubble(app->state.state)) {
                    std::printf("{\"event\":\"activate_host\",\"reason\":\"%s\"}\n", agent_state_str(app->state.state));
                    std::fflush(stdout);
                    activate_antigravity_win();
                    app->state.trigger_pat();
                } else {
                    std::printf("{\"event\":\"pat\",\"pet\":\"%s\",\"state\":\"%s\"}\n", pet_id_str(app->state.pet), agent_state_str(app->state.state));
                    std::fflush(stdout);
                    app->state.trigger_pat();
                }
                app->wake();
            }
            return 0;
        case WM_RBUTTONDOWN:
            app->right_down = true;
            app->right_dragged = false;
            app->down_pt = {GET_X_LPARAM(lp), GET_Y_LPARAM(lp)};
            app->last_pt = app->down_pt;
            SetCapture(hwnd);
            return 0;
        case WM_RBUTTONUP:
            ReleaseCapture();
            app->state.dragging_orbit = false;
            if (app->right_down && !app->right_dragged) {
                POINT spt; GetCursorPos(&spt);
                app->show_context_menu(spt);
            }
            app->right_down = false;
            app->right_dragged = false;
            return 0;
        case WM_KEYDOWN:
            switch (wp) {
                case VK_ESCAPE: case 'Q':
                    std::printf("{\"event\":\"user_quit\"}\n");
                    std::fflush(stdout);
                    PostQuitMessage(0);
                    return 0;
                case VK_TAB:
                    app->state.pet = next_pet(app->state.pet);
                    app->state.show_temp_bubble(pet_display_name(app->state.pet), 1.4f);
                    std::printf("{\"event\":\"pet_changed\",\"pet\":\"%s\"}\n", pet_id_str(app->state.pet));
                    std::fflush(stdout);
                    break;
                case '1':
                    app->state.pet = PetId::Prism;
                    app->state.show_temp_bubble("星拱灵", 1.4f);
                    std::printf("{\"event\":\"pet_changed\",\"pet\":\"prism\"}\n");
                    std::fflush(stdout);
                    break;
                case '2':
                    app->state.pet = PetId::Ferro;
                    app->state.show_temp_bubble("流光灵珠", 1.4f);
                    std::printf("{\"event\":\"pet_changed\",\"pet\":\"ferro\"}\n");
                    std::fflush(stdout);
                    break;
                case '3':
                    app->state.pet = PetId::Mobius;
                    app->state.show_temp_bubble("莫比乌斯环", 1.4f);
                    std::printf("{\"event\":\"pet_changed\",\"pet\":\"mobius\"}\n");
                    std::fflush(stdout);
                    break;
                case 'G':
                    app->state.set_angle_preset(app->state.angle_preset == AnglePreset::Gemini ? AnglePreset::Paws : AnglePreset::Gemini);
                    app->state.show_temp_bubble(app->state.angle_preset == AnglePreset::Gemini ? "Gemini 四角星" : "侧视角", 1.6f);
                    break;
                case 'P':
                    app->state.power_manual = true;
                    app->state.power_tier = (app->state.power_tier == PowerTier::Ac) ? PowerTier::Battery : PowerTier::Ac;
                    std::printf("{\"event\":\"power_changed\",\"tier\":\"%s\",\"manual\":true}\n", app->state.power_tier == PowerTier::Ac ? "ac" : "battery");
                    std::fflush(stdout);
                    break;
                case VK_OEM_4: app->apply_size(app->state.size_idx - 1); return 0; // '['
                case VK_OEM_6: app->apply_size(app->state.size_idx + 1); return 0; // ']'
                default: return 0;
            }
            app->wake();
            return 0;
        case WM_APP_IPC: {
            auto* line = reinterpret_cast<std::string*>(lp);
            bool keep_running = apply_ipc_line(app->state, *line);
            delete line;
            if (!keep_running) PostQuitMessage(0);
            else app->wake();
            return 0;
        }
        case WM_DESTROY:
            PostQuitMessage(0);
            return 0;
    }
    return DefWindowProcW(hwnd, msg, wp, lp);
}

int WINAPI wWinMain(HINSTANCE hInst, HINSTANCE, PWSTR, int) {
    SetProcessDpiAwarenessContext(DPI_AWARENESS_CONTEXT_PER_MONITOR_AWARE_V2);

    WinPetApp app;
    app.state.power_tier = detect_win_on_battery() ? PowerTier::Battery : PowerTier::Ac;
    app.state.sync_pixel_morph_immediate();
    app.state.dark = detect_win_dark_mode();

    WNDCLASSEXW wc{};
    wc.cbSize = sizeof(wc);
    wc.lpfnWndProc = WndProc;
    wc.hInstance = hInst;
    wc.hCursor = LoadCursorW(nullptr, IDC_ARROW);
    wc.lpszClassName = L"AntigravityPetWinClass";
    RegisterClassExW(&wc);

    RECT work{};
    SystemParametersInfoW(SPI_GETWORKAREA, 0, &work, 0);
    app.dpi = GetDpiForSystem();
    float scale = static_cast<float>(app.dpi) / 96.0f;
    app.px_w = static_cast<int>(std::round(SIZE_PRESETS[1].w * scale));
    app.px_h = static_cast<int>(std::round(SIZE_PRESETS[1].h * scale));
    int x = work.right - app.px_w - static_cast<int>(24 * scale);
    int y = work.bottom - app.px_h - static_cast<int>(28 * scale);

    app.hwnd = CreateWindowExW(
        WS_EX_TOPMOST | WS_EX_TOOLWINDOW | WS_EX_NOREDIRECTIONBITMAP,
        wc.lpszClassName, L"Antigravity Pet", WS_POPUP,
        x, y, app.px_w, app.px_h, nullptr, nullptr, hInst, &app);
    if (!app.hwnd || !app.init_d3d()) return 1;

    app.refresh_display_hz();
    ShowWindow(app.hwnd, SW_SHOWNOACTIVATE);

    // Background stdin NDJSON reader wakes GetMessageW from 0.0% CPU sleep immediately!
    HWND target_hwnd = app.hwnd;
    std::thread([target_hwnd]() {
        std::string line;
        while (std::getline(std::cin, line)) {
            if (line.empty()) continue;
            PostMessageW(target_hwnd, WM_APP_IPC, 0, reinterpret_cast<LPARAM>(new std::string(line)));
        }
    }).detach();

#if defined(_M_ARM64) || defined(__aarch64__)
    const char* arch = "arm64";
#else
    const char* arch = "x64";
#endif
    std::printf("{\"event\":\"ready\",\"platform\":\"win32\",\"arch\":\"%s\",\"engine\":\"win32-d3d11\",\"power_tier\":\"%s\"}\n",
                arch, app.state.power_tier == PowerTier::Ac ? "ac" : "battery");
    std::fflush(stdout);

    app.state.show_temp_bubble(app.state.power_tier == PowerTier::Ac ? "外接·3D光影" : "离电·像素2D", 2.0f);
    app.wake();

    MSG msg{};
    while (GetMessageW(&msg, nullptr, 0, 0) > 0) {
        TranslateMessage(&msg);
        DispatchMessageW(&msg);
    }
    return 0;
}
