# Handoff: twinether
Updated: 2026-12-04 22:03 ICT

Branch: develop

## ขอบเขต
วางแผนและพัฒนา TwinEther (เดิม Dual WAN Manager): เอกสาร, roadmap M0–M10 และตัวแอป ไม่รวมโปรเจกต์อื่นใน workspace

## เป้าหมาย
M5 Default Route Internet Health ลงแอปแล้ว; อยู่ช่วงใช้งาน/ตรวจรับ ส่วน Dual-ISP Gate ยัง pending

## ขั้นต่อไป
1. ให้น้องลอง M5 + Health Bento/Tooltip ที่ dist/health-bento-top/win-unpacked/TwinEther.exe; ถ้าต่อฟีเจอร์ให้เลือกงานที่ไม่ติด Dual-ISP Gate ตาม brief
2. เมื่อมีสอง ISP ให้เก็บ Binding/Counter/Capture และ Default Route switching evidence เพื่อเปิดแยกทุก Interface; Gate ยัง pending

## สถานะ
- 2026-12-04 กลับตำแหน่ง Bento เหนือกราฟแล้ว; build/package และ UI geometry/tooltip/axe สองธีมสามขนาดผ่าน; packaged Ethernet live ผ่าน ภาพ health-bento-top-light.png/dark.png
- 2026-12-04 UI ล่าสุด: Health Bento (Gateway/DNS/Internet) อยู่เหนือกราฟตาม feedback ล่าสุด พร้อมกราฟสูงขึ้น; Radix Tooltip ตาม Light/Dark แทน title สำคัญ รองรับ Hover/Focus/Escape/Collision; Dependency @radix-ui/react-tooltip 1.4.1
- รอบ Bento ผ่าน lint/typecheck/build/package, axe Light/Dark สามขนาด, Tooltip theme/keyboard/hoverable/viewport และ IP action; packaged Ethernet live/สลับธีม Session เดิมผ่าน ภาพ health-bento-light.png/dark.png
- 2026-12-04 M5 Default Route Mode ลงแอปแล้ว: Start/Stop ตาม Monitoring, Internet OK + HTTPS Latency, เส้นอื่น Not Checked; ตรวจ Route/Source/Epoch และยกเลิกงานเมื่อ Session/Route เปลี่ยน
- Shared Probe Rust 8, Agent Rust 13, CLI 5, Node 12 tests และ lint/build/package ผ่าน; mock Route/Session changes, Stop/Failed Start และ axe สองธีมสามขนาดผ่าน; packaged Ethernet HTTPS ผ่านพร้อม traffic ไม่สะดุด
- 2026-12-04 น้องรัน M5 CLI เองและส่งผลมา: Ethernet HTTPS 3/3 ผ่าน, Source/Socket Option/Route Index ตรง, Public IP เดียวกัน; TCP 31–48ms, TLS 52–65ms; Gate ยัง pending ตามเดิม
- 2026-12-04 M5 CLI แยกที่ rust/binding-spike พร้อม; Source Bind + IP_UNICAST_IF, readback/route/local address, TLS HTTPS Endpoint เดียวกัน และ Counter Delta; ไม่แก้ Route/Metric
- Ethernet HTTPS 3/3 รอบผ่าน, Public IP คงเดิม, Socket Option/Route Index ตรง; gatePassed=false/decisionGate=pending เพราะยังขาดสอง ISP และ Default Route switching
- CLI Binary: rust/binding-spike/target/release/binding-spike.exe; Electron ล่าสุด dist/health-bento-top/win-unpacked/TwinEther.exe
- 2026-12-04 ล่าสุด: Gateway/DNS Probe ทำเฉพาะ Monitoring session ที่ Start สำเร็จ และเฉพาะ monitoredIds; Stop ยกเลิก timers/ละทิ้ง late responses, sessionId แยกผลข้ามรอบ; ก่อน Start แสดงเริ่มติดตามเพื่อตรวจ
- รอบแก้ Start/Stop ผ่าน lint/build/package, mock idle/no probes, selected only, Stop/failed Start, late reply isolation และ section navigation; packaged Ethernet Start แล้ว Gateway/DNS ตอบและ traffic ต่อเนื่อง ไม่มี page/font errors
- 2026-12-04 M4 implementation: Gateway ICMP/source IPv4 รอบ 5 วินาที และ DNS UDP/source IPv4 รอบ 10 วินาที, timeout 750ms; แสดงผลใน overview/adapter cards โดยไม่หยุด traffic
- DNS ถาม A ของ example.com จาก DNS IPv4 ตัวแรกบนการ์ด, ตรวจ transaction/question/packet bounds; แยก no_reply/rcode failure/truncated; ยังไม่มี DNS TCP fallback หรือ IPv6 probe
- Rust 11/Node 11 เคส, lint/typecheck/build และ x64 package ผ่าน; shell ไม่ใช่ Admin; Gateway จริง <1ms ตรงกับ ping.exe, DNS จริงตอบได้
- mock UI สองธีม 1440/1024/768 ผ่าน axe, แยก DNS failed/Gateway timeout จาก Link status, ตรวจ polling 5s/10s ผ่าน
- packaged Ethernet สลับ section/ธีมขณะ live ยังเป็น session เดิม; persistence หลัง restart ผ่าน ไม่มี page/font errors
- UI ล่าสุด sidebar 88px, header 68px (compact 64px), โลโก้ 32px/ชื่อ 12px, เมนู 44px/ชื่อ 12px; หยุดรอบ UI ตามน้องแล้ว
- M3 ตรวจ Task Manager, Wi-Fi สองการ์ด และหนึ่งสัปดาห์: พักตามน้องสั่ง ยังไม่ถือว่าผ่านครบ
- PR #1 merge เข้า main แล้วที่ b279893; ถอด screenshots จาก Git และเพิ่ม ignore โดยเก็บภาพ 15 รูปในเครื่อง เปิด PR แก้ไขต่อจาก main; ภาพยังอยู่ในประวัติ main เดิม ไม่ได้รับอนุญาตให้ rewrite main

## การตัดสินใจ
- Screenshots เก็บเฉพาะเครื่องใน docs/screenshots/ ไม่ขึ้น Git; ignore directory นี้และไม่ลบไฟล์จริง
- 2026-12-04 น้องให้สลับตำแหน่งกลับเป็น Gateway/DNS/Internet Bento เหนือกราฟ และเปลี่ยน title สำคัญเป็น Tooltip พื้นหลังตามธีม; ใช้ Radix ร่วมชุด shadcn เดิม
- 2026-12-04 น้องให้บันทึกหลักการใน brief: อย่าเคร่ง Gate จนกันงานส่วนที่เดินต่อได้; Gate จำกัดความสามารถที่ยังไม่พิสูจน์ ไม่หยุดทั้ง Milestone อัตโนมัติ อุปกรณ์ไม่ครบ=Pending ไม่ใช่ Failed
- M5 ลง Internet Health บน Default Route ในแอปแล้ว; Start/Stop ตาม Monitoring, HTTPS Latency และ Not Checked สำหรับเส้นอื่น; ยังไม่ถือว่า Dual-ISP Gate ผ่าน (brief Section 17/M5 และ Section 23)
- 2026-12-04 น้องยังไม่มี Wi-Fi Adapter/ISP ที่สอง และให้ทำส่วนของ M5 ที่ทดสอบได้ก่อน; ทำ CLI Spike แยกจาก Production Agent/แอป
- Binding/HTTP/TLS/Route ย้ายเป็น shared crate rust/network-probe ให้ Agent/CLI ใช้ร่วมกัน; socket2/native-tls/httparse ตรวจ Certificate/Hostname และ HTTP framing/body; ไม่ Retry แบบ Unbound
- Windows IP_UNICAST_IF: Set เป็น Network Byte Order, Readback เป็น Host Byte Order (ทดสอบ Loopback/Ethernet แล้ว)
- scripts/rust-runner.mjs จัด GNU raw-dylib import ด้วย Rust bundled lld-link ผ่าน scripts/dlltool-lld.rs ให้ทั้ง Agent/CLI/Core; ต้องใส่ LIBRARY จาก -D ให้ถูก ไม่แก้ PATH/Toolchain ถาวร
- 2026-12-04 DNS success ใช้ DNS OK, resolution_failed ใช้ DNS Lookup Failed แทนคำว่าแปลงชื่อได้/ไม่ได้ตาม feedback น้อง; build ผ่าน
- 2026-12-04 น้องให้ Gateway/DNS เริ่มตรวจตามปุ่มเริ่มติดตามและหยุดตาม Monitoring; ไม่ Probe อัตโนมัติตอนเปิดแอป
- ศัพท์เฉพาะคงภาษาอังกฤษตามน้อง เช่น Gateway, DNS, Latency, Timeout, Packet Loss; อธิบายรอบ ๆ เป็นไทย ไม่แปลงศัพท์
- 2026-12-04 น้องให้หยุด UI และข้ามการตรวจรับ M3 ไว้ก่อน เพื่อเดินหน้า M4; อนุมัติให้ทำแล้ว
- M4 ใช้ ICMP และ DNS packet UDP แบบเล็กเอง; network worker แยกจาก traffic/stdout คิวจำกัด 8 งาน, main IPC รับเฉพาะ GUID แล้วอ่านปลายทางจริงจาก Windows
- 2026-12-04: sidebar แคบแบบ Discord ชื่อใต้ไอคอน; เมนูเปลี่ยน section จริง ไม่เลื่อนลง; คง NetworkAdapters instance เดิมเพื่อไม่ตัด monitor session
- แอปนำ เรียนระหว่างลงมือทำทีละชิ้น พี่อธิบายว่าทำอะไรและทำไมเขียนแบบนี้; ไม่บังคับ Rust Book/rustlings หรือแบบฝึกแยกก่อนเริ่ม (น้องยืนยัน 2026-12-03)
- Roadmap แบบ vertical slice M0–M10; Release 1 = M3 (adapter + traffic Mbps), Release 2 = M7 (MVP)
- ก่อนประกาศปิด M3/Release 1 ต้องยืนยันเทียบ Task Manager, Wi-Fi สองการ์ดจริง และใช้งาน 1 สัปดาห์; ณ ปิดรอบ UX/UI ยังไม่ได้ยืนยันสามรายการนี้ (Ethernet/ถอดสายจริงผ่านแล้ว)
- ช่วงที่ 1 (M0–M7) read-only ไม่ใช้ admin; ช่วงที่ 2 Control แบบ Speedify (M8 manual switch, M9 failover, M10 per-app proxy)
- ไม่ทำ bonding/redundant เพราะต้องมี server ปลายทาง
- Network ระดับใช้งานเป็น; routing/binding เรียนเฉพาะจุดใน M5 (spike + decision gate, fallback = ตรวจ Internet เฉพาะ default route, สถานะ not_checked)
- electron-vite ตั้งแต่วันแรก + อธิบายผ่านโค้ดจริง; shadcn/ui ตัวเดียว (ไม่ใช้ daisyUI); Lucide
- น้องชอบทั้ง Light/Dark และเลือกให้รวมเป็นสวิตช์ในแอปเดียว (2026-12-03); เปิดครั้งแรกตาม Windows แล้วจำโหมดที่เลือกใน localStorage; สลับทันทีโดยไม่ remount monitor; เลิกใช้ build modes/scripts แยกธีม
- ฟอนต์ตาม iEartHub: Noto Sans Thai Looped (หลัก 400/500/600/700) + Plus Jakarta Sans Variable (โลโก้/ตัวเลข/ข้อความเน้น), bundle ผ่าน Fontsource ใช้ออฟไลน์; renderer assetsInlineLimit=0 ให้ฟอนต์โหลดจากไฟล์ตาม CSP
- Motion for React ทำ animation ผ่าน opacity/transform และรองรับ Reduce Motion; ยังคง shadcn/ui ตามเดิม; ใช้ UX/UI Pro Max ต้นทางช่วยวางและตรวจ UX
- Rust ใช้ std::thread + channel ทบทวนที่ M5
- ล็อก: x64 only, agent เปิดตอน app start, restart ด้วยปุ่ม, จำ interface selection ใน config, event log 500 / chart 5 นาที
- ชื่อ TwinEther, slug twinether (ชื่อ Duolane/NetBraid ชนกับโปรเจกต์แนวเดียวกันบน GitHub)
- git ใช้ identity global (iE4rthDEV) เหมือน iearthub
- เมื่อเจอบั๊ก ให้ใช้สกิล bug-triage-assistant ประเมินก่อนแก้
- เก็บโน้ตนี้ใน repo (commit ขึ้น git) ตามที่น้องเลือก ใช้ path สัมพัทธ์เท่านั้น

## คำสั่งที่ใช้บ่อย
- npm run spike:binding -- --list / --all --repeat 3 / --interface <GUID>: M5 CLI; JSON เป็นหลักฐานยังไม่ผ่าน Gate
- npm run test:binding / test:probe / test:agent: CLI 5 / Shared Core 8 / Agent 13 tests; npm runner จัด GNU Toolchain adapter ให้อัตโนมัติ
- npm run dev: เปิดแอประหว่างพัฒนา
- npm run lint / npm test: ตรวจโค้ดและ Node tests
- npm run build:unpack: build Agent + typecheck + renderer + Windows x64 unpacked; npm runner หา Cargo ให้
- ตัวแอป M5 ล่าสุด: dist/health-bento-top/win-unpacked/TwinEther.exe
- เอกสาร UX/UI: docs/ux-refresh-th.md; ภาพล่าสุด docs/screenshots/theme-switch-light.png และ theme-switch-dark.png

## งานที่เสร็จแล้ว
- 2026-12-04 commit 56d20cc รวม Desktop Monitoring/Health Bento/Tooltip/Binding CLI; PR #1 develop → main merge แล้ว: https://github.com/iE4rthDEV/twinether/pull/1
- 2026-12-04 Health Bento ใต้กราฟ + themed Tooltip ผ่าน packaged/live และ UI accessibility/keyboard checks; docs/ux-refresh-th.md อัปเดต
- 2026-12-04 M5 Default Route Internet Health ลงแอปและ packaged Ethernet ผ่าน; Start/Stop, HTTPS Latency, Not Checked, Route/Session invalidation; brief/README อัปเดต ภาพ docs/screenshots/m5-default-route-light.png และ m5-default-route-dark.png
- 2026-12-04 M5 ส่วน CLI/Single-Ethernet Spike ผ่าน HTTPS 3 รอบ; README/brief อัปเดต พร้อมตรวจ Dual ISP ต่อเมื่อมีอุปกรณ์
- 2026-12-04 M4 Gateway/DNS IPv4 implementation + automated/live single-Ethernet validation ผ่าน; README/brief อัปเดต ภาพ docs/screenshots/m4-local-health-light.png และ m4-local-health-dark.png
- 2026-12-04 compact sidebar/theme icon/section navigation ตามภาพ; packaged live ผ่าน ภาพล่าสุด docs/screenshots/compact-sidebar-light.png และ compact-sidebar-dark.png
- 2026-12-03 ผู้ใช้สั่งปิดงานรอบ UX/UI TwinEther: สี/ฟอนต์ iEartHub, Motion, ตัวอักษรอ่านชัด และสวิตช์ Light/Dark รวมในแอปเดียว; build:unpack ผ่าน พร้อม Agent ที่ dist/win-unpacked/TwinEther.exe
- 2026-12-03 สวิตช์ธีมผ่าน lint/build/package, keyboard, persistence หลังเปิดแอปใหม่, storage failure, Reduce Motion และ axe สองธีม 4 ขนาด; packaged Ethernet live เปลี่ยนธีมแล้วยังคง session เดิม
- 2026-12-03 M3 implementation: GetIfTable2 counters, Start/Stop, Mbps ต่อการ์ด, กราฟ 5 นาที; Node 9/Rust 5 เคสผ่านในรอบที่ตรวจ และ Ethernet จริง/ถอดสายผ่านตามที่ผู้ใช้ยืนยัน
- 2026-12-03 M2 Discovery ผ่านครบ รวมจำ selection และ Disable/Enable การ์ดจริงที่ผู้ใช้ยืนยัน
- 2026-12-03 M1 scaffold, lifecycle/JSONL และ Windows executable ผ่าน; ปิด npm audit 7 รายการในรอบนั้น พร้อม walkthrough ภาษาไทย
- 2026-12-02 Grilling ไอเดีย + brief v2 + ตั้งชื่อ TwinEther + สร้าง repo และ push commit แรก: เสร็จ
