// Zero-dependency COFF .rsrc (.syso) generator for Windows amd64 & arm64 Go executables.
// Embeds PNG app icon (RT_ICON + RT_GROUP_ICON) and PerMonitorV2 DPI-aware manifest (RT_MANIFEST).
package main

import (
	"bytes"
	"encoding/binary"
	"flag"
	"fmt"
	"image/png"
	"os"
)

const (
	rtIcon      = 3
	rtGroupIcon = 14
	rtManifest  = 24

	machineAMD64 = 0x8664
	machineARM64 = 0xAA64

	relocAMD64Addr32NB = 0x0003
	relocARM64Addr32NB = 0x0002
)

const manifestXML = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<assembly xmlns="urn:schemas-microsoft-com:asm.v1" manifestVersion="1.0">
  <assemblyIdentity version="2.0.0.0" processorArchitecture="*" name="Antigravity.Customized.Launcher" type="win32"/>
  <description>Antigravity (Customized) Launcher</description>
  <trustInfo xmlns="urn:schemas-microsoft-com:asm.v3">
    <security>
      <requestedPrivileges>
        <requestedExecutionLevel level="asInvoker" uiAccess="false"/>
      </requestedPrivileges>
    </security>
  </trustInfo>
  <application xmlns="urn:schemas-microsoft-com:asm.v3">
    <windowsSettings>
      <dpiAware xmlns="http://schemas.microsoft.com/SMI/2005/WindowsSettings">true/pm</dpiAware>
      <dpiAwareness xmlns="http://schemas.microsoft.com/SMI/2016/WindowsSettings">PerMonitorV2, PerMonitor</dpiAwareness>
    </windowsSettings>
  </application>
</assembly>
`

type resItem struct {
	resType uint32
	resID   uint32
	data    []byte
}

func align4(n int) int {
	return (n + 3) &^ 3
}

func buildGroupIcon(pngBytes []byte) ([]byte, error) {
	cfg, err := png.DecodeConfig(bytes.NewReader(pngBytes))
	if err != nil {
		return nil, err
	}
	w, h := byte(cfg.Width), byte(cfg.Height)
	if cfg.Width >= 256 {
		w = 0
	}
	if cfg.Height >= 256 {
		h = 0
	}
	var buf bytes.Buffer
	// GRPICONDIR (6 bytes)
	_ = binary.Write(&buf, binary.LittleEndian, uint16(0)) // Reserved
	_ = binary.Write(&buf, binary.LittleEndian, uint16(1)) // Type = Icon
	_ = binary.Write(&buf, binary.LittleEndian, uint16(1)) // Count = 1
	// GRPICONDIRENTRY (14 bytes)
	buf.WriteByte(w)
	buf.WriteByte(h)
	buf.WriteByte(0)                                                     // ColorCount
	buf.WriteByte(0)                                                     // Reserved
	_ = binary.Write(&buf, binary.LittleEndian, uint16(1))               // Planes
	_ = binary.Write(&buf, binary.LittleEndian, uint16(32))              // BitCount
	_ = binary.Write(&buf, binary.LittleEndian, uint32(len(pngBytes)))   // BytesInRes
	_ = binary.Write(&buf, binary.LittleEndian, uint16(1))               // nID = 1
	return buf.Bytes(), nil
}

// Build a clean 3-level Windows .rsrc section + COFF object file.
func buildCOFF(arch string, items []resItem) ([]byte, error) {
	var machine uint16
	var relocType uint16
	switch arch {
	case "amd64":
		machine = machineAMD64
		relocType = relocAMD64Addr32NB
	case "arm64":
		machine = machineARM64
		relocType = relocARM64Addr32NB
	default:
		return nil, fmt.Errorf("unsupported arch: %s", arch)
	}

	// Layout of .rsrc section:
	//   Root dir (16 + 8*N)
	//   For each item i:
	//     Name/ID dir (16 + 8)
	//     Lang dir (16 + 8)
	//     Data entry (16) -> needs ADDR32NB reloc at offset +0 pointing to .rsrc + dataOffset
	//   Raw data blobs (4-byte aligned)
	n := len(items)
	rootSize := 16 + 8*n
	perItemMeta := (16 + 8) + (16 + 8) + 16 // 64 bytes per item
	metaTotal := rootSize + perItemMeta*n

	dataOffsets := make([]uint32, n)
	cur := align4(metaTotal)
	for i, it := range items {
		dataOffsets[i] = uint32(cur)
		cur = align4(cur + len(it.data))
	}
	rsrc := make([]byte, cur)

	putU16 := func(off int, v uint16) { binary.LittleEndian.PutUint16(rsrc[off:], v) }
	putU32 := func(off int, v uint32) { binary.LittleEndian.PutUint32(rsrc[off:], v) }

	// Root directory
	putU16(14, uint16(n)) // NumberOfIdEntries
	relocOffsets := make([]uint32, n)

	for i, it := range items {
		nameDirOff := rootSize + i*perItemMeta
		langDirOff := nameDirOff + 24
		dataEntOff := langDirOff + 24

		// Root entry i -> Name/ID dir
		eOff := 16 + i*8
		putU32(eOff, it.resType)
		putU32(eOff+4, 0x80000000|uint32(nameDirOff))

		// Name/ID dir (1 entry) -> Lang dir
		putU16(nameDirOff+14, 1)
		putU32(nameDirOff+16, it.resID)
		putU32(nameDirOff+20, 0x80000000|uint32(langDirOff))

		// Lang dir (1 entry, LANG_NEUTRAL = 0x0409 / 0) -> Data entry
		putU16(langDirOff+14, 1)
		putU32(langDirOff+16, 0x0409)
		putU32(langDirOff+20, uint32(dataEntOff))

		// IMAGE_RESOURCE_DATA_ENTRY
		putU32(dataEntOff+0, dataOffsets[i]) // OffsetToData (RVA via ADDR32NB relocation)
		putU32(dataEntOff+4, uint32(len(it.data)))
		putU32(dataEntOff+8, 0) // CodePage
		putU32(dataEntOff+12, 0)
		relocOffsets[i] = uint32(dataEntOff)

		copy(rsrc[dataOffsets[i]:], it.data)
	}

	// COFF file layout:
	//   FileHeader (20)
	//   SectionHeader ".rsrc" (40)
	//   Section raw data (len(rsrc))
	//   Relocations (10 * n)
	//   Symbol table (18 bytes: 1 symbol ".rsrc")
	//   String table (4 bytes: size = 4)
	const fileHdrSize = 20
	const secHdrSize = 40
	rawPtr := uint32(fileHdrSize + secHdrSize)
	relocPtr := rawPtr + uint32(len(rsrc))
	symPtr := relocPtr + uint32(10*n)

	var out bytes.Buffer
	// IMAGE_FILE_HEADER
	_ = binary.Write(&out, binary.LittleEndian, machine)
	_ = binary.Write(&out, binary.LittleEndian, uint16(1))      // NumberOfSections
	_ = binary.Write(&out, binary.LittleEndian, uint32(0))      // TimeDateStamp
	_ = binary.Write(&out, binary.LittleEndian, symPtr)         // PointerToSymbolTable
	_ = binary.Write(&out, binary.LittleEndian, uint32(1))      // NumberOfSymbols
	_ = binary.Write(&out, binary.LittleEndian, uint16(0))      // SizeOfOptionalHeader
	_ = binary.Write(&out, binary.LittleEndian, uint16(0x0104)) // Characteristics

	// IMAGE_SECTION_HEADER ".rsrc"
	secName := [8]byte{'.', 'r', 's', 'r', 'c', 0, 0, 0}
	out.Write(secName[:])
	_ = binary.Write(&out, binary.LittleEndian, uint32(0))          // VirtualSize
	_ = binary.Write(&out, binary.LittleEndian, uint32(0))          // VirtualAddress
	_ = binary.Write(&out, binary.LittleEndian, uint32(len(rsrc)))  // SizeOfRawData
	_ = binary.Write(&out, binary.LittleEndian, rawPtr)             // PointerToRawData
	_ = binary.Write(&out, binary.LittleEndian, relocPtr)           // PointerToRelocations
	_ = binary.Write(&out, binary.LittleEndian, uint32(0))          // PointerToLinenumbers
	_ = binary.Write(&out, binary.LittleEndian, uint16(n))          // NumberOfRelocations
	_ = binary.Write(&out, binary.LittleEndian, uint16(0))          // NumberOfLinenumbers
	_ = binary.Write(&out, binary.LittleEndian, uint32(0x40000040)) // CNT_INITIALIZED_DATA | MEM_READ

	out.Write(rsrc)

	// Relocations (relative to symbol 0 ".rsrc")
	for _, roff := range relocOffsets {
		_ = binary.Write(&out, binary.LittleEndian, roff)      // VirtualAddress
		_ = binary.Write(&out, binary.LittleEndian, uint32(0)) // SymbolTableIndex (.rsrc)
		_ = binary.Write(&out, binary.LittleEndian, relocType) // Type = ADDR32NB
	}

	// Symbol table: 1 section symbol ".rsrc"
	out.Write(secName[:])
	_ = binary.Write(&out, binary.LittleEndian, uint32(0)) // Value
	_ = binary.Write(&out, binary.LittleEndian, int16(1))  // SectionNumber = 1
	_ = binary.Write(&out, binary.LittleEndian, uint16(0)) // Type
	out.WriteByte(3)                                       // StorageClass = STATIC
	out.WriteByte(0)                                       // NumberOfAuxSymbols

	// Empty string table (size = 4)
	_ = binary.Write(&out, binary.LittleEndian, uint32(4))

	return out.Bytes(), nil
}

func main() {
	iconPath := flag.String("icon", "", "path to PNG icon")
	arch := flag.String("arch", "amd64", "amd64 or arm64")
	outPath := flag.String("out", "", "output .syso path")
	flag.Parse()

	if *iconPath == "" || *outPath == "" {
		fmt.Fprintln(os.Stderr, "usage: genrsrc -icon <png> -arch <amd64|arm64> -out <file.syso>")
		os.Exit(1)
	}
	pngBytes, err := os.ReadFile(*iconPath)
	if err != nil {
		fmt.Fprintf(os.Stderr, "read icon: %v\n", err)
		os.Exit(1)
	}
	grpBytes, err := buildGroupIcon(pngBytes)
	if err != nil {
		fmt.Fprintf(os.Stderr, "parse png: %v\n", err)
		os.Exit(1)
	}

	// Types must be in ascending numeric order in Windows resource directory!
	items := []resItem{
		{resType: rtIcon, resID: 1, data: pngBytes},
		{resType: rtGroupIcon, resID: 1, data: grpBytes},
		{resType: rtManifest, resID: 1, data: []byte(manifestXML)},
	}
	coff, err := buildCOFF(*arch, items)
	if err != nil {
		fmt.Fprintf(os.Stderr, "build coff: %v\n", err)
		os.Exit(1)
	}
	if err := os.WriteFile(*outPath, coff, 0o644); err != nil {
		fmt.Fprintf(os.Stderr, "write syso: %v\n", err)
		os.Exit(1)
	}
}
