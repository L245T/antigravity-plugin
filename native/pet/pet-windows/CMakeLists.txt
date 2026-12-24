cmake_minimum_required(VERSION 3.22)
project(antigravity-pet-windows LANGUAGES CXX)

set(CMAKE_CXX_STANDARD 20)
set(CMAKE_CXX_STANDARD_REQUIRED ON)

add_executable(antigravity-pet-windows WIN32 main.cpp)
target_include_directories(antigravity-pet-windows PRIVATE "${CMAKE_CURRENT_SOURCE_DIR}/../pet-common")

if(MSVC)
  # Static CRT (/MT) so users never need vcruntime140.dll installed!
  set_property(TARGET antigravity-pet-windows PROPERTY MSVC_RUNTIME_LIBRARY "MultiThreaded")
  target_compile_options(antigravity-pet-windows PRIVATE /O2 /Os /GL /utf-8 /W3)
  target_link_options(antigravity-pet-windows PRIVATE /LTCG /OPT:REF /OPT:ICF)
endif()

target_link_libraries(antigravity-pet-windows PRIVATE
  d3d11 dxgi d3dcompiler dcomp d2d1 dwrite windowscodecs ole32 user32 gdi32
)
