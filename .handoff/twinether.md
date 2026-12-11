# Handoff: twinether
Updated: 2026-12-11 21:26 ICT

Branch: develop

## ขอบเขต
วางแผนและพัฒนา TwinEther (เดิม Dual WAN Manager): เอกสาร, roadmap M0–M10 และตัวแอป ไม่รวมโปรเจกต์อื่นใน workspace

## การตัดสินใจ
- M3 one-week ยังไม่ปิดล่วงหน้า; ผู้ใช้อนุมัติ M6 เฉพาะ Event Log จำกัด 500 รายการเมื่อ 2026-12-11; Packet Loss/Captive Portal ยังไม่เริ่ม
- Gate จำกัดความสามารถที่ยังพิสูจน์ไม่ได้ ไม่หยุดทั้ง Milestone; หลักฐาน Gate ดู docs/m3-m5-acceptance-th.md
- Internet Health ใช้ Endpoint เดิม IPv4; ไม่เพิ่ม Custom Endpoint/Speed Test/Failover หรือ Tokio โดยไม่มีความจำเป็น
- ความถูกต้องของ Probe: shared network-probe, Source Bind + IP_UNICAST_IF, DNS/Route จำกัดตาม Interface, TLS ตรวจ Certificate/Hostname และ HTTP body; ไม่ retry แบบ Unbound; Session/Route/Source เปลี่ยนต้องไม่รับผลเก่า
- Rust ใช้ std::thread + bounded queues แยก Traffic/local/Internet; IPC รับ GUID และอ่าน IP/ปลายทางจาก Windows; IP_UNICAST_IF setter ใช้ Network Byte Order แต่ readback เป็น Host Byte Order
- Gateway/DNS/Internet เริ่มและหยุดตาม Monitoring เฉพาะการ์ดที่เลือก; Discovery refresh 15s, Gateway 5s, DNS 10s; navigation/Theme ต้องไม่ remount หรือตัด session/history
- Summary UX: นับ connected จริง; selected offline จึงเพิ่มตัวหารพร้อมคำอธิบาย; offline ไม่ติ๊กไม่นับ ส่วน traffic รวมเฉพาะ live finite/nonnegative, 0 เป็นค่าจริง, partial มี caption และไม่มี live จึงแสดง —
- UX: Health Bento เหนือกราฟ, sidebar แคบ/เมนูแยก section, shadcn+Radix Tooltip/Lucide, Motion รองรับ Reduce Motion; Light/Dark สวิตช์เดียว เริ่มตาม Windows แล้วจำค่าใน localStorage
- Font ออฟไลน์: Noto Sans Thai Looped 400/500/600/700 และ Plus Jakarta Sans Variable; renderer assetsInlineLimit=0 ตาม CSP; ศัพท์ Network คงอังกฤษและอธิบายรอบ ๆ เป็นไทย
- พัฒนาแบบแอปนำ/เรียนจากโค้ดจริง ไม่บังคับ Rust Book/rustlings ก่อน; roadmap M0–M10, Release1=M3/Release2=M7, Windows x64, ช่วง M0–M7 read-only ไม่ต้อง Admin; ไม่ทำ bonding/redundant ที่ต้องมี server
- เมื่อพบบั๊กให้ bug-triage ประเมินก่อนแก้; ถ้าจะแก้ไฟล์สำคัญหรือไฟล์นอกโปรเจกต์ต้องแจ้งผู้ใช้; ทดสอบ Firewall/Metric ต้องขออนุญาตเป็นรายครั้งและคืนค่าทุกครั้ง
- Git: ใช้ global identity iE4rthDEV; ทำงานบน develop แล้ว PR เข้า main; PR title อังกฤษแบบ Conventional Commit, body ไทย/ศัพท์เทคนิคอังกฤษ สรุปสั้น + Changes/Validation/Remaining validation ตามขนาดงาน; screenshots เก็บ local docs/screenshots/ ไม่ rewrite main เดิม
- Lore นี้ track ใน repo ตามผู้ใช้ ใช้ path สัมพัทธ์; รวม/ตัดข้อซ้ำหรือประวัติเก่าที่ไม่กระทบงานได้; GNU runner ใช้ scripts/dlltool-lld.rs + Rust bundled lld-link (ต้องมี LIBRARY จาก -D) ไม่แก้ PATH/toolchain ถาวร

## เป้าหมาย
M6 Event Detection + Session Event Log จำกัด 500 รายการ ลงแอปและตรวจ Link หลุด/กลับมาจริงแล้ว; commit/push แล้ว ไม่ถือว่าปิด M6 ทั้งหมด

## ขั้นต่อไป
1. Event Log ตรวจ Wi-Fi Disable/Enable+reconnect และ Ethernet physical unplug/replug ผ่านแล้ว; รอผู้ใช้เลือกงานถัดไป
2. หลังตรวจรับ Event Log ค่อยเลือกงาน Packet Loss/Gateway window หรือ Captive Portal; ไม่เปลี่ยน Routing/Firewall โดยไม่ได้รับอนุญาต

## สถานะ
- 2026-12-11 21:20 ICT: commit ed64315 (feat: add session event log capped at 500 entries) push ไป origin/develop แล้ว; pull --rebase ไม่เปลี่ยนงาน; หลัง push branch ตรง remote ก่อนอัปเดต lore นี้
- 2026-12-11 มี TP-Link Wi-Fi 6 PCIe Adapter แล้ว; Windows เห็น Ethernet/Wi-Fi Up และ packaged Internet OK ทั้งคู่; ไม่ได้ยืนยัน ISP ที่สองรอบนี้
- Event Log ใหม่: pure state machine + workspace hook + หน้าเหตุการณ์; baseline/Unknown/stale/session guards, จำกัด 500; Stop เก็บไว้ Start สำเร็จค่อยล้าง ไม่มี disk/export
- Node45/45 (Event Log9), lint/typecheck/build/package ผ่าน; UI mock transitions/lifecycle + axe Light/Dark 1440/1024/768 ผ่าน; packaged สองการ์ดจริง baseline/navigation/theme/Stop ผ่าน ไม่มี page errors; ทดสอบจริงด้วย Computer Use แล้ว: Wi-Fi Disconnected21:13:20/Connected21:15:11, Ethernet Disconnected21:16:30/Connected21:17:14; Link events ไม่สร้าง health loss ซ้ำ Wi-Fi ยังวิ่งตอนถอด LAN; ทั้งสองกลับ Gateway/DNS/Internet OK และเปิด Monitoring หน้าเหตุการณ์ไว้
- M7 เตรียม Installer/packaged-path และทดสอบ Clean Windows ได้; ยังไม่ประกาศ Release 2 ก่อน M6/ข้อค้างตรวจรับครบ

- ระหว่างรอมี Ethernet HTTPS timeout/restored เป็นช่วงก่อนปิด Wi-Fiด้วย จึงไม่นับเป็นผล Link test หรือ Internet ทั้งเส้นดับ; Wi-Fiเปิดการ์ดคืนแล้วต้องให้ผู้ใช้ต่อ SSID เดิม ไม่ได้เปลี่ยน Routing/Firewall

## คำสั่งที่ใช้บ่อย
- npm run spike:binding -- --list / --all --repeat 3 / --interface <GUID>: M5 CLI; CLI flag ยัง pending แบบ hardcoded; ผลตรวจ Gate จริงดู docs/m3-m5-acceptance-th.md
- npm run test:binding / test:probe / test:agent: CLI 5 / Shared Core 12 / Agent 9 tests; npm runner จัด GNU Toolchain adapter ให้อัตโนมัติ
- npm run dev: เปิดแอประหว่างพัฒนา
- npm run lint / npm test: ตรวจโค้ดและ Node tests
- npm run build:unpack: build Agent + typecheck + renderer + Windows x64 unpacked; npm runner หา Cargo ให้
- ตัวแอปล่าสุด: dist/win-unpacked/TwinEther.exe
- เอกสาร UX/UI: docs/ux-refresh-th.md; ภาพล่าสุด docs/screenshots/theme-switch-light.png และ theme-switch-dark.png

## งานที่เสร็จแล้ว
- 2026-12-08 เขียน docs/m4-walkthrough-th.md และ m5-walkthrough-th.md จากโค้ดจริง + ลิงก์ใน README; commit e6afd2f และ merge เข้า main ผ่าน PR #5 แล้ว
- 2026-12-08 ปิดงาน M5 Internet Health แยก Interface: commit 4d83978 merge เข้า main ผ่าน PR #4 แล้ว; M3 one-week ยังเปิดอยู่
- 2026-12-05 M5 per-interface DNS/HTTPS ส่งมอบครบ: Node36/Rust26, packaged สองISP/failure isolation/route switching/Start-Stop/Light-Dark ผ่าน และย่อการตัดสินใจเหลือ13ข้อ
- 2026-12-05 PR #3 รวมงาน Discovery/UX Summary merge เข้า main แล้ว; Body ภาษาไทย + Changes/Validation/Remaining validation ตามรูปแบบ PR ที่ผู้ใช้เลือก
- 2026-12-05 แก้ UX count/partial traffic summary, regression ใหม่14เคส/Nodeรวม31, lint/typecheck/build/package และ live Light/Dark ผ่าน; คืนselectionเฉพาะLANและเปิดMonitoringกลับ
- 2026-12-05 ปิดรอบตรวจรับ M3–M5/แก้ stale discovery ตามผู้ใช้: Node17/Rust26, lint/typecheck/build/package, live สอง ISP/route switching/DNS block และ physical 2→1→2 ผ่าน; ผลและข้อจำกัดที่ docs/m3-m5-acceptance-th.md
- 2026-12-04 commit 56d20cc รวม Desktop Monitoring/Health Bento/Tooltip/Binding CLI; PR #1 develop → main merge แล้ว: https://github.com/iE4rthDEV/twinether/pull/1
- 2026-12-04 Health Bento ใต้กราฟ + themed Tooltip ผ่าน packaged/live และ UI accessibility/keyboard checks; docs/ux-refresh-th.md อัปเดต
- 2026-12-04 M5 Default Route Internet Health ลงแอปและ packaged Ethernet ผ่าน; Start/Stop, HTTPS Latency, Not Checked, Route/Session invalidation; brief/README อัปเดต ภาพ docs/screenshots/m5-default-route-light.png และ m5-default-route-dark.png
- 2026-12-02–04 เริ่มโปรเจกต์/M1–M4/UX เดิม และ M5 CLI Single-Ethernet Spike ผ่านตามเอกสารโปรเจกต์; M4 Gateway/DNS IPv4 + single-Ethernet validation ผ่าน ภาพ docs/screenshots/m4-local-health-*.png
