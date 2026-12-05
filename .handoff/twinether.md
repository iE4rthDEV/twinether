# Handoff: twinether
Updated: 2026-12-05 16:17 ICT

Branch: develop

## ขอบเขต
วางแผนและพัฒนา TwinEther (เดิม Dual WAN Manager): เอกสาร, roadmap M0–M10 และตัวแอป ไม่รวมโปรเจกต์อื่นใน workspace

## เป้าหมาย
แก้ UX summary ตามผู้ใช้: นับ connected จริง + selected offline; รวม traffic จาก live adapters แม้บางการ์ด Offline โดยบอกว่าเป็นยอดรวมบางส่วน

## ขั้นต่อไป
1. ให้ผู้ใช้ตรวจ UX summary ตัวใหม่ที่ dist/win-unpacked/TwinEther.exe ต่อและเก็บ feedback; ผู้ใช้อนุญาต commit/push และเปิด PR แล้ว 2026-12-05
2. M3 one-week และ M5 per-interface delivery ยังไม่ปิด; ดูรายงาน docs/m3-m5-acceptance-th.md และไม่เริ่ม M6

## สถานะ
- ณก่อน commit รอบ UX: HEAD 344fc91 บน develop; งานรอบตรวจรับเดิม push แล้ว และผู้ใช้อนุญาตให้เปิด PR หลังแก้ UX เสร็จ
- ตัวแก้รอบใหม่: adapter-connections/traffic-totals helpers + component + 14 regression เคส; Node31/31 และ lint/typecheck/build/package ผ่าน; bug_triage review ไม่พบ blocker
- Packaged UI ผ่านทั้ง Light/Dark: Connected สองใบ=2การ์ด, Wi-Fi Offline/ไม่ติ๊ก=1การ์ด, Offline/ติ๊ก=1/2พร้อมคำอธิบาย; aggregate live LAN2.19/0.94Mbpsยังแสดงเมื่อ Wi-Fi Offlineพร้อมcaption1/2 ยอดรวมไม่หาย
- หลังตรวจคืนselectionเฉพาะEthernet/DarkและเปิดMonitoringกลับ; Wi-FiยังDisconnectedตามผู้ใช้ ไม่มีการเปลี่ยนระบบเครือข่ายในรอบUX

## การตัดสินใจ
- 2026-12-05 ผู้ใช้ให้ lore บันทึก แล้ว commit/push และเปิด PR หลังแก้ UX summary ทั้งสองจุด; ยกเลิกการพัก PR เดิม
- 2026-12-05 ตามผู้ใช้: summary แสดงจำนวน connected จริง ถ้ามีการ์ด selected แต่ offline จึงแสดง connected/total พร้อมอธิบาย; offline ไม่ติ๊กต้องไม่นับ การ์ด connected แม้ไม่ติ๊กยังนับ
- 2026-12-05 ตามผู้ใช้: aggregate Download/Upload รวมเฉพาะ live sample finite/nonnegative, 0 เป็นค่าจริง; แสดง partial caption ถ้ามีข้อมูลไม่ครบ และแสดง — เมื่อไม่มี live data เลย
- ปิดเฉพาะรอบตรวจรับ/แก้บั๊ก 2026-12-05 ตามผู้ใช้ ไม่ใช่ปิดทุก Milestone: M3 ยังรอใช้จริงครบหนึ่งสัปดาห์; M5 Binding evidence ผ่านแต่ Internet Health ทุก Interface ยังไม่ implement/ตรวจรับ; ยังไม่เริ่ม M6
- 2026-12-05 ผู้ใช้ยืนยันต้องตรวจ M ที่ค้างให้ครบก่อนเริ่ม M ถัดไป; อนุญาต Firewall เฉพาะ Agent/เปลี่ยน Interface Metric ชั่วคราวพร้อมคืนค่า และอนุญาตแก้ network-adapters.tsx หลัง triage แล้ว
- std::thread ยังพอสำหรับขอบเขตปัจจุบันที่แยก Traffic/local/Internet workers และคิวจำกัด; integration ยืนยัน ping/traffic ตอบระหว่าง probe ไม่มีเหตุเพิ่ม async runtime ในรอบตรวจนี้
- Screenshots เก็บเฉพาะเครื่องใน docs/screenshots/ ไม่ขึ้น Git; ignore directory นี้และไม่ลบไฟล์จริง
- 2026-12-04 น้องให้สลับตำแหน่งกลับเป็น Gateway/DNS/Internet Bento เหนือกราฟ และเปลี่ยน title สำคัญเป็น Tooltip พื้นหลังตามธีม; ใช้ Radix ร่วมชุด shadcn เดิม
- 2026-12-04 น้องให้บันทึกหลักการใน brief: อย่าเคร่ง Gate จนกันงานส่วนที่เดินต่อได้; Gate จำกัดความสามารถที่ยังไม่พิสูจน์ ไม่หยุดทั้ง Milestone อัตโนมัติ อุปกรณ์ไม่ครบ=Pending ไม่ใช่ Failed
- M5 แอปยังเป็น Default Route mode; 2026-12-05 หลักฐาน Dual-ISP Gate ผ่านแล้วตาม docs/m3-m5-acceptance-th.md แต่ยังไม่เปิด Internet Health ทุก Interface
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
- ก่อนปิด M3/Release 1 ต้องใช้จริงครบหนึ่งสัปดาห์; Task Manager และถอด LAN ขณะ Wi-Fi graph ทำงานผ่านแล้ว 2026-12-05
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
- npm run spike:binding -- --list / --all --repeat 3 / --interface <GUID>: M5 CLI; CLI flag ยัง pending แบบ hardcoded; ผลตรวจ Gate จริงดู docs/m3-m5-acceptance-th.md
- npm run test:binding / test:probe / test:agent: CLI 5 / Shared Core 8 / Agent 13 tests; npm runner จัด GNU Toolchain adapter ให้อัตโนมัติ
- npm run dev: เปิดแอประหว่างพัฒนา
- npm run lint / npm test: ตรวจโค้ดและ Node tests
- npm run build:unpack: build Agent + typecheck + renderer + Windows x64 unpacked; npm runner หา Cargo ให้
- ตัวแอปล่าสุด: dist/win-unpacked/TwinEther.exe
- เอกสาร UX/UI: docs/ux-refresh-th.md; ภาพล่าสุด docs/screenshots/theme-switch-light.png และ theme-switch-dark.png

## งานที่เสร็จแล้ว
- 2026-12-05 แก้ UX count/partial traffic summary, regression ใหม่14เคส/Nodeรวม31, lint/typecheck/build/package และ live Light/Dark ผ่าน; คืนselectionเฉพาะLANและเปิดMonitoringกลับ
- 2026-12-05 ปิดรอบตรวจรับ M3–M5/แก้ stale discovery ตามผู้ใช้: Node17/Rust26, lint/typecheck/build/package, live สอง ISP/route switching/DNS block และ physical 2→1→2 ผ่าน; ผลและข้อจำกัดที่ docs/m3-m5-acceptance-th.md
- 2026-12-04 commit 56d20cc รวม Desktop Monitoring/Health Bento/Tooltip/Binding CLI; PR #1 develop → main merge แล้ว: https://github.com/iE4rthDEV/twinether/pull/1
- 2026-12-04 Health Bento ใต้กราฟ + themed Tooltip ผ่าน packaged/live และ UI accessibility/keyboard checks; docs/ux-refresh-th.md อัปเดต
- 2026-12-04 M5 Default Route Internet Health ลงแอปและ packaged Ethernet ผ่าน; Start/Stop, HTTPS Latency, Not Checked, Route/Session invalidation; brief/README อัปเดต ภาพ docs/screenshots/m5-default-route-light.png และ m5-default-route-dark.png
- 2026-12-04 M5 ส่วน CLI/Single-Ethernet Spike ผ่าน HTTPS 3 รอบ; README/brief อัปเดต พร้อมตรวจ Dual ISP ต่อเมื่อมีอุปกรณ์
- 2026-12-04 M4 Gateway/DNS IPv4 implementation + automated/live single-Ethernet validation ผ่าน; README/brief อัปเดต ภาพ docs/screenshots/m4-local-health-light.png และ m4-local-health-dark.png
- 2026-12-04 compact sidebar/theme icon/section navigation ตามภาพ; packaged live ผ่าน ภาพล่าสุด docs/screenshots/compact-sidebar-light.png และ compact-sidebar-dark.png
- 2026-12-03 ผู้ใช้สั่งปิดงานรอบ UX/UI TwinEther: สี/ฟอนต์ iEartHub, Motion, ตัวอักษรอ่านชัด และสวิตช์ Light/Dark รวมในแอปเดียว; build:unpack ผ่าน พร้อม Agent ที่ dist/win-unpacked/TwinEther.exe
- 2026-12-02–03 เริ่มโปรเจกต์/brief/Git และ M1–M3/UX/theme/accessibility ผ่านตามหลักฐานในเอกสารโปรเจกต์
