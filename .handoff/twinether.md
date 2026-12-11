# Handoff: twinether
Updated: 2026-12-11 21:55 ICT

Branch: develop

## ขอบเขต
วางแผนและพัฒนา TwinEther (เดิม Dual WAN Manager): เอกสาร, roadmap M0–M10 และตัวแอป ไม่รวมโปรเจกต์อื่นใน workspace

## การตัดสินใจ
- M3 one-week ยังไม่ปิดล่วงหน้า; 2026-12-11 ผู้ใช้สั่งทำ M6 ทั้งหมดจน tests ผ่าน และถามเฉพาะ unexplained test failure; implement ครบ แต่ natural Wi-Fi Portal expiry acceptance ยัง Pending ตาม brief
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
M6 implement ครบ Packet Loss/Captive Portal/Event Log; automated/controlled/UI/live baseline ผ่าน แต่ยังไม่ปิด DoD จริงทั้งหมดเพราะไม่มีหลักฐาน Wi-Fi หอหมดอายุแล้ว Redirect

## ขั้นต่อไป
1. เก็บ natural Wi-Fi Portal expiry→Redirect→Login Required เมื่อมีเหตุการณ์จริง; controlled TCP/UI ผ่านแล้ว ไม่ทดแทนหลักฐานนี้
2. เมื่อครบหลักฐานที่ค้างค่อยปิด M6; M3 one-week/overnight soak จริงยังแยกเปิด ไม่ติ๊กผ่านล่วงหน้า; M7 Installer ยังไม่เริ่ม

## สถานะ
- งานรอบ M6 ต่อจาก develop 306bdeb; Git สถานะล่าสุดดู git log/status
- Packet Loss: Gateway ICMP 120s/min10/cap24, stale>15s Unknown; local error ไม่ใช่ packet loss; Source/Gateway/Session/Traffic Offline reset แม้ Discovery ยังเก่า; slow cadence8s x10 failures=100% ผ่าน
- Portal: per-interface DNS+HTTP www.msftconnecttest.com/connecttest.txt; exact200 body→not_detected, Redirect/511→login_required, failure/timeout/unexpected→unknown; no redirect follow/login/Location IPC; worker2+queue4 แยกHTTPS
- Shared interface_probe รักษา DNS/Source Bind/IP_UNICAST_IF/Route Epoch/Session/Source guards ให้ HTTPS/Portal; ไม่เพิ่ม Tokio หรือแก้ Routing/Firewall
- แก้ EventLog startup race: baseline floor ใช้ sessionStartedAt หลัง Start ACK ไม่ใช้เวลาที่ React effect เริ่ม; ชุด UI เดิม loss/recovery/Stop/failedStart/newStart ผ่าน
- Node57/57, Rust Agent10/Core15/CLI5, lint/typecheck/build ผ่าน; UI mockทั้งหมด+axe Light/Dark1440/1024/768 และ Login Required ผ่าน; controlled bound TCP clear→redirect→clear ผ่าน
- Live packaged Ethernet+TP-Link Wi-Fi: HTTPS OK/Portal HTTP200 expectedทั้งคู่, รอ10 Gateway probesจริงแล้ว Packet Lossมีค่าทั้งสอง, navigation/theme/Stopผ่าน ไม่มีpageerrors ใช้configแยกและไม่เปลี่ยนเครือข่าย
- Packageล่าสุด dist/m6-diagnostics/win-unpacked/TwinEther.exe; tests/หลักฐาน/ข้อจำกัดที่ docs/m6-acceptance-th.md; EventLog500ผ่าน48h logical-time stress ไม่ใช่literalovernight
- Review Standards/Spec findingsด้านimplementationแก้หมด; natural Portal expiryยังPending ไม่อ้างผ่านDoDทั้งหมด

## คำสั่งที่ใช้บ่อย
- npm run spike:binding -- --list / --all --repeat 3 / --interface <GUID>: M5 CLI; CLI flag ยัง pending แบบ hardcoded; ผลตรวจ Gate จริงดู docs/m3-m5-acceptance-th.md
- npm run test:binding / test:probe / test:agent: CLI 5 / Shared Core 15 / Agent 10 tests; npm runner จัด GNU Toolchain adapter ให้อัตโนมัติ
- npm run test:ui: build + Edge mock UI/lifecycle/axe; npm run test:live: ตรวจ package M6 สองการ์ดจริง/configแยก
- npm run dev: เปิดแอประหว่างพัฒนา
- npm run lint / npm test: ตรวจโค้ดและ Node tests
- npm run build:unpack: build Agent + typecheck + renderer + Windows x64 unpacked; npm runner หา Cargo ให้
- ตัวแอปล่าสุด: dist/m6-diagnostics/win-unpacked/TwinEther.exe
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
