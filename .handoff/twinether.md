# Handoff: twinether
Updated: 2026-12-05 23:46 ICT

Branch: develop

## ขอบเขต
วางแผนและพัฒนา TwinEther (เดิม Dual WAN Manager): เอกสาร, roadmap M0–M10 และตัวแอป ไม่รวมโปรเจกต์อื่นใน workspace

## เป้าหมาย
M5 Internet Health แยก Interface implement/ตรวจรับครบแล้ว อยู่ช่วงบันทึกและส่งมอบงาน

## ขั้นต่อไป
1. ส่งมอบงาน M5 ที่ตรวจรับครบให้ผู้ใช้และตรวจ Git diff ก่อน commit
2. M3 one-week ยังไม่ครบ; ยังไม่เริ่ม M6 หรือเพิ่มฟีเจอร์นอกขอบเขตโดยอัตโนมัติ

## สถานะ
- ณ 8a1158a + working changes: M5 per-interface DNS/HTTPS, Agent2workers, Renderer2slots และ UI Per Interface เสร็จ; ยังไม่ commit รอบนี้
- Node36/36, shared Probe12/12, Agent9/9, CLI5/5, lint/typecheck/build/package ผ่าน; M4 DNS ใช้ shared resolver เดียวกันแทน parser ซ้ำ
- Packaged สอง ISP ผ่าน: ทั้งสอง Internet OK, บล็อกเฉพาะ Wi-Fi DNS แล้ว LAN ยัง OK แม้ย้าย Default Route ไป Wi-Fi; ปลดบล็อก/Stop-Start/Light-Dark และสลับ Route กลับผ่าน
- คืน Firewall rules เหลือ0/AutomaticMetric เดิม25-45ครบและ controller ออก; แอป Dark mode เปิด Monitoring สองการ์ดไว้; ไม่เปลี่ยน DNS config
- Review Standards0/Spec0 findings; รายละเอียด docs/m3-m5-acceptance-th.md หัวข้อ M5 completion; PR#3 เดิม mergeแล้ว ส่วน M3 one-week ยังไม่ปิด

## การตัดสินใจ
- คำสั่งล่าสุด 2026-12-05: ทำ M5 ให้ครบ ตัดส่วนไม่จำเป็นต่อการใช้งานได้; M3 one-week ยังไม่ปิดล่วงหน้า และยังไม่เริ่ม M6
- Gate จำกัดความสามารถที่ยังพิสูจน์ไม่ได้ ไม่หยุดทั้ง Milestone; Dual-ISP Binding evidence 18/18 และสลับ Default Route ผ่านแล้ว ดู docs/m3-m5-acceptance-th.md
- M5 ส่งมอบ Internet Status/HTTPS Latency แยกการ์ดที่เลือกตาม Monitoring; ใช้ Endpoint เดิม IPv4, ไม่เพิ่ม Custom Endpoint/Speed Test/Failover หรือ Tokio โดยไม่มีความจำเป็น
- ความถูกต้องของ Probe: shared network-probe, Source Bind + IP_UNICAST_IF, DNS/Route จำกัดตาม Interface, TLS ตรวจ Certificate/Hostname และ HTTP body; ไม่ retry แบบ Unbound; Session/Route/Source เปลี่ยนต้องไม่รับผลเก่า
- Rust ใช้ std::thread + bounded queues แยก Traffic/local/Internet; IPC รับ GUID และอ่าน IP/ปลายทางจาก Windows; IP_UNICAST_IF setter ใช้ Network Byte Order แต่ readback เป็น Host Byte Order
- Gateway/DNS/Internet เริ่มและหยุดตาม Monitoring เฉพาะการ์ดที่เลือก; Discovery refresh 15s, Gateway 5s, DNS 10s; navigation/Theme ต้องไม่ remount หรือตัด session/history
- Summary UX: นับ connected จริง; selected offline จึงเพิ่มตัวหารพร้อมคำอธิบาย; offline ไม่ติ๊กไม่นับ ส่วน traffic รวมเฉพาะ live finite/nonnegative, 0 เป็นค่าจริง, partial มี caption และไม่มี live จึงแสดง —
- UX: Health Bento เหนือกราฟ, sidebar แคบ/เมนูแยก section, shadcn+Radix Tooltip/Lucide, Motion รองรับ Reduce Motion; Light/Dark สวิตช์เดียว เริ่มตาม Windows แล้วจำค่าใน localStorage
- Font ออฟไลน์: Noto Sans Thai Looped 400/500/600/700 และ Plus Jakarta Sans Variable; renderer assetsInlineLimit=0 ตาม CSP; ศัพท์ Network คงอังกฤษและอธิบายรอบ ๆ เป็นไทย
- พัฒนาแบบแอปนำ/เรียนจากโค้ดจริง ไม่บังคับ Rust Book/rustlings ก่อน; roadmap M0–M10, Release1=M3/Release2=M7, Windows x64, ช่วง M0–M7 read-only ไม่ต้อง Admin; ไม่ทำ bonding/redundant ที่ต้องมี server
- เมื่อพบบั๊กให้ bug-triage ประเมินก่อนแก้; ถ้าจะแก้ไฟล์สำคัญหรือไฟล์นอกโปรเจกต์ต้องแจ้งผู้ใช้; เคยอนุญาตทดสอบ Firewall/Metric ชั่วคราวเฉพาะงานนี้และต้องคืนค่า
- Git: ใช้ global identity iE4rthDEV; PR title อังกฤษแบบ Conventional Commit, body ไทย/ศัพท์เทคนิคอังกฤษ สรุปสั้น + Changes/Validation/Remaining validation ตามขนาดงาน; screenshots เก็บ local docs/screenshots/ ไม่ rewrite main เดิม
- Lore นี้ track ใน repo ตามผู้ใช้ ใช้ path สัมพัทธ์; รวม/ตัดข้อซ้ำหรือประวัติเก่าที่ไม่กระทบงานได้; GNU runner ใช้ scripts/dlltool-lld.rs + Rust bundled lld-link (ต้องมี LIBRARY จาก -D) ไม่แก้ PATH/toolchain ถาวร

## คำสั่งที่ใช้บ่อย
- npm run spike:binding -- --list / --all --repeat 3 / --interface <GUID>: M5 CLI; CLI flag ยัง pending แบบ hardcoded; ผลตรวจ Gate จริงดู docs/m3-m5-acceptance-th.md
- npm run test:binding / test:probe / test:agent: CLI 5 / Shared Core 12 / Agent 9 tests; npm runner จัด GNU Toolchain adapter ให้อัตโนมัติ
- npm run dev: เปิดแอประหว่างพัฒนา
- npm run lint / npm test: ตรวจโค้ดและ Node tests
- npm run build:unpack: build Agent + typecheck + renderer + Windows x64 unpacked; npm runner หา Cargo ให้
- ตัวแอปล่าสุด: dist/win-unpacked/TwinEther.exe
- เอกสาร UX/UI: docs/ux-refresh-th.md; ภาพล่าสุด docs/screenshots/theme-switch-light.png และ theme-switch-dark.png

## งานที่เสร็จแล้ว
- 2026-12-05 M5 per-interface DNS/HTTPS ส่งมอบครบ: Node36/Rust26, packaged สองISP/failure isolation/route switching/Start-Stop/Light-Dark ผ่าน และย่อการตัดสินใจเหลือ13ข้อ
- 2026-12-05 PR #3 รวมงาน Discovery/UX Summary merge เข้า main แล้ว; Body ภาษาไทย + Changes/Validation/Remaining validation ตามรูปแบบ PR ที่ผู้ใช้เลือก
- 2026-12-05 แก้ UX count/partial traffic summary, regression ใหม่14เคส/Nodeรวม31, lint/typecheck/build/package และ live Light/Dark ผ่าน; คืนselectionเฉพาะLANและเปิดMonitoringกลับ
- 2026-12-05 ปิดรอบตรวจรับ M3–M5/แก้ stale discovery ตามผู้ใช้: Node17/Rust26, lint/typecheck/build/package, live สอง ISP/route switching/DNS block และ physical 2→1→2 ผ่าน; ผลและข้อจำกัดที่ docs/m3-m5-acceptance-th.md
- 2026-12-04 commit 56d20cc รวม Desktop Monitoring/Health Bento/Tooltip/Binding CLI; PR #1 develop → main merge แล้ว: https://github.com/iE4rthDEV/twinether/pull/1
- 2026-12-04 Health Bento ใต้กราฟ + themed Tooltip ผ่าน packaged/live และ UI accessibility/keyboard checks; docs/ux-refresh-th.md อัปเดต
- 2026-12-04 M5 Default Route Internet Health ลงแอปและ packaged Ethernet ผ่าน; Start/Stop, HTTPS Latency, Not Checked, Route/Session invalidation; brief/README อัปเดต ภาพ docs/screenshots/m5-default-route-light.png และ m5-default-route-dark.png
- 2026-12-04 M5 ส่วน CLI/Single-Ethernet Spike ผ่าน HTTPS 3 รอบ; README/brief อัปเดต พร้อมตรวจ Dual ISP ต่อเมื่อมีอุปกรณ์
- 2026-12-04 M4 Gateway/DNS IPv4 implementation + automated/live single-Ethernet validation ผ่าน; README/brief อัปเดต ภาพ docs/screenshots/m4-local-health-light.png และ m4-local-health-dark.png
- 2026-12-02–04 เริ่มโปรเจกต์/M1–M4/UX เดิมผ่านตามเอกสารโปรเจกต์
