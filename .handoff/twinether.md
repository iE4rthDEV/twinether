# Handoff: twinether
Updated: 2026-12-02 10:27

Branch: main

## ขอบเขต
วางแผนและพัฒนา TwinEther (เดิม Dual WAN Manager): เอกสาร, roadmap M0–M10 และตัวแอป ไม่รวมโปรเจกต์อื่นใน workspace

## เป้าหมาย
เริ่ม M0 ปูพื้น (Rust Book บทที่ 1–10 + rustlings, แบบฝึกหัด Electron ต่อมือแบบทิ้งได้, Network ระดับใช้งาน)

## ขั้นต่อไป
1. ทำ M0 ตาม Section 17 ของ docs/project-brief-th-v2.md (น้องทำเอง พี่ช่วยอธิบายเมื่อติด)
2. เริ่ม M1: ตรวจและ pin เวอร์ชัน Electron / electron-vite / Tailwind / shadcn / electron-builder ก่อนสร้างโปรเจกต์

## สถานะ
- เอกสาร v2 เสร็จ: docs/project-brief-th-v2.md
- commit แรก 10b2cf5 push ขึ้น origin/main แล้ว (ณ 2026-12-02 10:24) remote: github.com/iE4rthDEV/twinether
- โน้ตนี้ย้ายเข้า repo แล้ว ยังไม่ได้ commit (ณ 2026-12-02 10:27)
- ยังไม่มีโค้ด (src/, rust/ จะสร้างตอน M1)

## การตัดสินใจ
- แอปนำ เรียนเท่าที่จำเป็น เพราะอยากได้เครื่องมือใช้จริงเร็ว
- Roadmap แบบ vertical slice M0–M10; Release 1 = M3 (adapter + traffic Mbps), Release 2 = M7 (MVP)
- ช่วงที่ 1 (M0–M7) read-only ไม่ใช้ admin; ช่วงที่ 2 Control แบบ Speedify (M8 manual switch, M9 failover, M10 per-app proxy)
- ไม่ทำ bonding/redundant เพราะต้องมี server ปลายทาง
- Network ระดับใช้งานเป็น; routing/binding เรียนเฉพาะจุดใน M5 (spike + decision gate, fallback = ตรวจ Internet เฉพาะ default route, สถานะ not_checked)
- electron-vite ตั้งแต่วันแรก + แบบฝึกต่อมือใน M0; shadcn/ui ตัวเดียว (ไม่ใช้ daisyUI); Lucide
- Rust ใช้ std::thread + channel ทบทวนที่ M5
- ล็อก: x64 only, agent เปิดตอน app start, restart ด้วยปุ่ม, จำ interface selection ใน config, event log 500 / chart 5 นาที
- ชื่อ TwinEther, slug twinether (ชื่อ Duolane/NetBraid ชนกับโปรเจกต์แนวเดียวกันบน GitHub)
- git ใช้ identity global (iE4rthDEV) เหมือน iearthub
- เก็บโน้ตนี้ใน repo (commit ขึ้น git) ตามที่น้องเลือก ใช้ path สัมพัทธ์เท่านั้น

## ไฟล์ที่แตะ
- docs/project-brief-th-v2.md: เอกสาร v2 ทั้งฉบับ
- README.md, .gitignore, .gitattributes: setup repo
- .handoff/twinether.md: โน้ตนี้
- ฉบับเดิม dual-wan-manager-project-brief-th.md อยู่นอก repo ไม่ได้แก้

## งานที่เสร็จแล้ว
- 2026-12-02 Grilling ไอเดีย + เขียน brief v2 + ตั้งชื่อ + สร้าง repo และ push commit แรก: เสร็จ
