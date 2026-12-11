# Handoff: twinether
Updated: 2026-12-12 01:10 ICT

Branch: develop

## ขอบเขต
วางแผนและพัฒนา TwinEther (เดิม Dual WAN Manager): เอกสาร, roadmap M0–M10 และตัวแอป ไม่รวมโปรเจกต์อื่นใน workspace

## การตัดสินใจ
- ปิดรอบส่งมอบ M6 ตามผู้ใช้ 2026-12-11; ข้อค้างจริงเหลือข้อเดียว: natural Wi-Fi Portal expiry (ผู้ใช้จะแจ้งทันทีเมื่อ session หมดอายุ) ตาม docs/m6-acceptance-th.md
- M6 Packet Loss: Gateway ICMP window120s/min10/cap24, stale>15s Unknown; IPC/local error ไม่ใช่ failed packet; reset ตาม Session/Source/Gateway/Traffic Offline แม้ Discovery ยังเก่า
- M6 Portal: bound DNS/HTTP www.msftconnecttest.com/connecttest.txt; exact200 body→not_detected, Redirect/511→login_required, failure/timeout/unexpected→unknown; ไม่ตาม Redirect/ไม่ Login/ไม่ส่ง Location เข้า IPC; worker2+queue4 แยกHTTPS
- Event Log baseline ใช้ sessionStartedAt หลัง Start ACK ไม่ใช้เวลาเริ่ม React effect เพื่อไม่ทิ้งผล probe แรกที่ตอบเร็ว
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
M7 Windows installer: ตรวจ Packaged Path + ทดสอบบนเครื่องสะอาด + Failure Scenarios 16.1 บน build ที่ package แล้ว; ข้อค้าง M6 เหลือ natural Portal expiry

## ขั้นต่อไป
1. M7: ผู้ใช้เลือกติดตั้งบนเครื่องนี้ (ใช้คนเดียว) แทน VM; ผู้ใช้ตัดสินปิด M7 (ข้อจำกัด: ไม่มี VM สะอาด, Portal expiry จริงรอเหตุการณ์) ผู้ใช้ตัดสินว่าจะปิด M7 ตามข้อจำกัดปัจจุบัน หรือรอ VM สะอาด/Portal expiry จริง; ไม่งั้นเลือกงานถัดไป (M8–M10 เริ่มหลังปิด M7)
2. รัน Failure Scenarios Section 16.1 บน build ที่ติดตั้งแล้ว แล้วเขียน docs/m7-acceptance-th.md; M8–M10 เริ่มหลัง M7 เท่านั้น
3. เมื่อผู้ใช้แจ้งว่า Wi-Fi หอหมดอายุ ให้เก็บหลักฐาน Redirect→Login Required ลง docs/m6-acceptance-th.md แล้วปิดข้อ Pending

## สถานะ
- 2026-12-11 23:47 npm run build:win ผ่าน: dist/twinether-0.1.0-setup.exe (NSIS x64, ~124MB, ไม่ sign) และ network-agent.exe อยู่ใน resources; config electron-builder/Path Resolution (process.resourcesPath) มีอยู่แล้ว; 
- 2026-12-11 23:55 ติดตั้ง silent (/S, per-user ไม่ใช้ Admin) ที่ %LOCALAPPDATA%\Programs\twinether แล้ว; รันด้วย PATH ตัด Node/Rust (หาไม่เจอ) Agent ถูกเรียกจาก resources\network-agent.exe และไม่มี process ค้างหลังปิดหน้าต่าง; 
- verify-m6-live.mjs ชี้ตัวติดตั้งผ่าน (2 การ์ด Internet OK/Portal ไม่พบ/Loss 0/10, ไม่มี page error); เขียน docs/m7-acceptance-th.md (ยังไม่ commit); 
- Wi-Fi disconnect บนตัวติดตั้งผ่าน (scripts/verify-m7-wifi-drop.mjs ใหม่ ยังไม่ commit; Ethernet ไม่ดับ, ต่อกลับ OK, ไม่มี process ค้าง); 
- Ethernet disconnect (ผู้ใช้ถอดสายเอง) ผ่านบนตัวติดตั้ง: Offline ใน ~13s, Wi-Fi ไม่กระทบ, เสียบกลับแล้ว OK, ไม่มี process ค้าง (scripts/verify-m7-ethernet-drop.mjs ใหม่ ยังไม่ commit); 
- DNS failure ผ่านบนตัวติดตั้ง (บล็อก port 53 เฉพาะ Agent ผ่าน Firewall rule ชั่วคราว, UAC กดโดยผู้ใช้): DNS ไม่ตอบ/Internet Timeout ไม่ใช่ Offline, ปลดแล้วกลับ OK, rule เหลือ 0; scripts/verify-m7-dns-block.mjs ใหม่ (ยังไม่ commit); 
- Uninstall ผ่าน (/S, exit 0, ลบ dir+registry+shortcut, ไม่มี process ค้าง; เหลือ %APPDATA%\twinether กับ Local\twinether-updater ตั้งใจไม่ลบ); ตอนนี้แอปไม่ได้ติดตั้งแล้ว; 
- commit d165865 push develop และเปิด PR #8 (https://github.com/iE4rthDEV/twinether/pull/8) และ merge เข้า main แล้ว (218be71); develop sync ตรง main; checklist M7 ใน brief อัปเดตแล้ว (VM สะอาด + Portal expiry จริงยังไม่ติ๊ก), uninstall, VM สะอาด (ไม่ทำ)
- 2026-12-11 ผู้ใช้ยืนยัน M3 one-week ใช้งานครบ (ปิด M3/Release 1); overnight soak ตัดทิ้งเพราะต้องปิดคอม ไม่นับเป็นข้อค้าง; docs/README/brief อัปเดตแล้ว; PR #7 merge เข้า main (56a303a) แล้ว; develop sync จาก main และ push แล้ว ตรง origin พร้อมเริ่มงานถัดไป

## ไฟล์ที่แตะ
- docs/m7-acceptance-th.md: หลักฐาน M7 (ใหม่)
- README.md, docs/m3-m5-acceptance-th.md, docs/m6-acceptance-th.md, docs/project-brief-th-v2.md: สถานะ M3 one-week/overnight soak

## คำสั่งที่ใช้บ่อย
- npm run spike:binding -- --list / --all --repeat 3 / --interface <GUID>: M5 CLI; CLI flag ยัง pending แบบ hardcoded; ผลตรวจ Gate จริงดู docs/m3-m5-acceptance-th.md
- npm run test:binding / test:probe / test:agent: CLI 5 / Shared Core 15 / Agent 10 tests; npm runner จัด GNU Toolchain adapter ให้อัตโนมัติ
- npm run test:ui: build + Edge mock UI/lifecycle/axe; npm run test:live: ตรวจ package M6 สองการ์ดจริง/configแยก
- npm run dev: เปิดแอประหว่างพัฒนา
- npm run lint / npm test: ตรวจโค้ดและ Node tests
- npm run build:unpack: build Agent + typecheck + renderer + Windows x64 unpacked; npm runner หา Cargo ให้
- ตัวแอปล่าสุด: dist/m6-diagnostics/win-unpacked/TwinEther.exe
- หลักฐาน M6: docs/m6-acceptance-th.md; ภาพ local docs/screenshots/m6-diagnostics-*.png
- เอกสาร UX/UI: docs/ux-refresh-th.md; ภาพล่าสุด docs/screenshots/theme-switch-light.png และ theme-switch-dark.png

## งานที่เสร็จแล้ว
- 2026-12-11 ผู้ใช้ยืนยัน M3 one-week ครบ; ตัด overnight soak: ปิด M3/Release 1 ในเอกสาร; PR #7 (https://github.com/iE4rthDEV/twinether/pull/7) merge แล้ว พร้อม CLAUDE.md (ไม่ใส่ Generated with Claude Code ใน PR, ไม่ใส่ Co-Authored-By ใน commit)
- 2026-12-11 ปิดรอบ M6: Packet Loss/Captive Portal/Event Log ส่งขึ้น develop และ PR #6 merge เข้า main แล้ว (https://github.com/iE4rthDEV/twinether/pull/6); Node57/Rust30, lint/typecheck/build/package, controlled TCP/UI/axe และ Ethernet+Wi-Fi live ผ่าน; ข้อค้างจริงอยู่ใน การตัดสินใจ
- 2026-12-08 เขียน docs/m4-walkthrough-th.md และ m5-walkthrough-th.md จากโค้ดจริง + ลิงก์ใน README; commit e6afd2f และ merge เข้า main ผ่าน PR #5 แล้ว
- 2026-12-08 ปิดงาน M5 Internet Health แยก Interface: commit 4d83978 merge เข้า main ผ่าน PR #4 แล้ว; M3 one-week ยังเปิดอยู่
- 2026-12-05 M5 per-interface DNS/HTTPS ส่งมอบครบ: Node36/Rust26, packaged สองISP/failure isolation/route switching/Start-Stop/Light-Dark ผ่าน และย่อการตัดสินใจเหลือ13ข้อ
- 2026-12-05 PR #3 รวมงาน Discovery/UX Summary merge เข้า main แล้ว; Body ภาษาไทย + Changes/Validation/Remaining validation ตามรูปแบบ PR ที่ผู้ใช้เลือก
- 2026-12-05 แก้ UX count/partial traffic summary, regression ใหม่14เคส/Nodeรวม31, lint/typecheck/build/package และ live Light/Dark ผ่าน; คืนselectionเฉพาะLANและเปิดMonitoringกลับ
- 2026-12-05 ปิดรอบตรวจรับ M3–M5/แก้ stale discovery ตามผู้ใช้: Node17/Rust26, lint/typecheck/build/package, live สอง ISP/route switching/DNS block และ physical 2→1→2 ผ่าน; ผลและข้อจำกัดที่ docs/m3-m5-acceptance-th.md
- 2026-12-04 commit 56d20cc รวม Desktop Monitoring/Health Bento/Tooltip/Binding CLI; PR #1 develop → main merge แล้ว: https://github.com/iE4rthDEV/twinether/pull/1
- 2026-12-04 Health Bento ใต้กราฟ + themed Tooltip ผ่าน packaged/live และ UI accessibility/keyboard checks; docs/ux-refresh-th.md อัปเดต
- 2026-12-02–04 ตั้งโปรเจกต์/M1–M4/UX และ M5 CLI/Default Route เดิมผ่านตาม brief, walkthroughs และประวัติ Git
