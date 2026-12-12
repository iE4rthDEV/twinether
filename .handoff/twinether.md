# Handoff: twinether
Updated: 2026-12-12 10:40 ICT

Branch: develop

## ขอบเขต
วางแผนและพัฒนา TwinEther (เดิม Dual WAN Manager): เอกสาร, roadmap M0–M10 และตัวแอป ไม่รวมโปรเจกต์อื่นใน workspace

## การตัดสินใจ
- M8 scope (ผู้ใช้ตัดสิน 2026-12-12): Helper Admin แยก ขอ UAC ตอนสั่งเปลี่ยน (แอปหลักไม่ใช้ Admin); Rollback = บันทึก metric เดิมลงไฟล์ก่อนแก้ + กู้ตอนเปิดแอปครั้งต่อไป + ปุ่มคืนค่าในแอป (ไม่ใช้ Windows Service); รอบแรกสลับเส้นหลักด้วยมือ + confirm + ตรวจจาก Routing Table จริง + Rollback ไม่รวม M9 Auto Failover/M10
- ปิดรอบส่งมอบ M7 ตามผู้ใช้ 2026-12-12: ยอมรับว่าไม่ทดสอบบน VM/เครื่องสะอาด (ใช้ติดตั้งเครื่องนี้+ตัด PATH แทน เพราะใช้คนเดียว); ข้อค้างเดียวยังเป็น Portal expiry จริง; ติ๊กใน brief เฉพาะ 3 ข้อที่ทำจริง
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
M6/M7 ปิดครบ; M8 Manual Switch ส่งมอบแล้ว: Spike + design + Helper (rust/metric-helper) + ต่อแอป (route-control.ts, IPC, UI หน้าการ์ดเครือข่าย) merge เข้า main แล้ว (PR #11 6f3e290, #12 d23dcb1, #13 0db4c9d; develop ff ตรง main); ทดสอบจริงผ่านครบ ทั้ง Admin จริง, แอปที่ติดตั้ง (คลิกจริง กด Yes/No) และ npm test 76 / helper test 22; ข้อจำกัดที่ยังเหลือ: ถอดสายจริง, หลาย Interface พร้อมกัน (เครื่องนี้มี 2)

## ขั้นต่อไป
1. M9 Auto Failover (brief section M9): ใช้ Health ช่วงที่ 1 เป็นเงื่อนไข + กลไกสลับของ M8; ต้องมี Hysteresis กันสลับไปมา; ข้อจำกัดที่พิสูจน์แล้วใน M8: Metric ย้ายเฉพาะ Connection ใหม่ (Connection เดิมไม่ย้ายเส้น) และค่า Metric เป็น runtime ที่ Adapter reset ล้างได้ → ต้องอ่านค่าจริงเสมอ; auto-rollback ตาม Internet probe ต้องวัดจากฝั่งแอป (เสี่ยง UAC ซ้ำ ต้องออกแบบก่อน)
2. แอปติดตั้งค้างอยู่ที่ %LOCALAPPDATA%\Programs\twinether (ถอด: `Uninstall TwinEther.exe /S`); ทดสอบ Metric/Admin ครั้งต่อไปต้องขออนุญาตใหม่ทุกครั้ง; สคริปต์คลิกจริง `node scripts/verify-m8-app-click.mjs <dir> decline|accept`

## สถานะ
- 2026-12-12 10:39 main = 0db4c9d (PR #13 merge); develop ff ตรง main ที่ 0db4c9d (ahead origin/develop 3 commit ที่ merge ไปแล้ว ยังไม่ push; มีแต่ lore ที่แก้ในเครื่อง ยังไม่ commit)
- M6: Portal expiry จริง (Wi-Fi 302 Login Required) + recovery ผ่าน ปิดแล้ว; M7: ตัวติดตั้ง/ถอน/ตัด PATH/ถอดสาย/DNS block ผ่านแล้ว (ยอมรับว่าไม่ทดสอบ VM สะอาด)
- M8: Helper + แอป + แพ็กใน installer ผ่านครบ; npm test 76 / helper test 22 / UI mock M8+M6 ผ่าน; แอปที่ติดตั้งคลิกจริง Yes/No ผ่าน; Metric เครื่องนี้กลับค่าเดิม (Wi-Fi ifIndex2 10/10, Ethernet ifIndex15 50/50, manual ทั้งคู่)
- ค้างอยู่: ถอดสายจริง, สลับหลาย Interface พร้อมกัน (เครื่องนี้มี 2); lint มี error 15 รายการเดิมใน .claude/worktrees/lore-twinether-12034c (นอกโค้ดโปรเจกต์)

## ไฟล์ที่แตะ
- rust/metric-helper/: Helper Admin (plan/state/win/main), rust/metric-spike/: Spike อ้างอิง
- src/main/route-control.ts, src/shared/backend.ts, src/preload/index.ts, src/main/index.ts: IPC เรียก Helper
- src/renderer/src/{components/route-panel.tsx,use-route-control.ts,lib/route-control.ts}: UI + ข้อความไทย
- docs/m8-design-th.md: ออกแบบ/ข้อค้นพบ/หลักฐานทดสอบ M8; tests/route-control.test.mjs, scripts/verify-m8-*.mjs

## คำสั่งที่ใช้บ่อย
- npm run spike:binding -- --list / --all --repeat 3 / --interface <GUID>: M5 CLI; CLI flag ยัง pending แบบ hardcoded; ผลตรวจ Gate จริงดู docs/m3-m5-acceptance-th.md
- npm run test:binding / test:probe / test:agent: CLI 5 / Shared Core 15 / Agent 10 tests; npm runner จัด GNU Toolchain adapter ให้อัตโนมัติ
- npm run test:ui: build + Edge mock UI/lifecycle/axe; npm run test:live: ตรวจ package M6 สองการ์ดจริง/configแยก
- M8: `npm run build:helper` (build + hash), `npm run test:helper` (22), `npm run test:route-ui` (UI mock); คลิกจริง `node scripts/verify-m8-app-click.mjs "C:/Users/iE4rthS/AppData/Local/Programs/twinether" decline|accept` (เปลี่ยน Metric จริง ต้องขออนุญาตก่อนทุกครั้ง); อ่านสถานะ `...\resources\metric-helper.exe status`
- npm run dev: เปิดแอประหว่างพัฒนา
- npm run lint / npm test: ตรวจโค้ดและ Node tests
- npm run build:unpack: build Agent + typecheck + renderer + Windows x64 unpacked; npm runner หา Cargo ให้
- ตัวแอปล่าสุด: dist/m6-diagnostics/win-unpacked/TwinEther.exe
- หลักฐาน M6: docs/m6-acceptance-th.md; ภาพ local docs/screenshots/m6-diagnostics-*.png
- เอกสาร UX/UI: docs/ux-refresh-th.md; ภาพล่าสุด docs/screenshots/theme-switch-light.png และ theme-switch-dark.png

## งานที่เสร็จแล้ว
- 2026-12-12 M8 Manual Switch: Helper + ต่อแอป + ทดสอบ Admin/แอปติดตั้งจริง (กด Yes/No) + แก้บั๊ก UAC cancel; PR #11, #12, #13 merge เข้า main แล้ว (0db4c9d)
- 2026-12-12 M8 Spike + design doc: พิสูจน์สลับเส้น/Rollback/กู้หลังถูกฆ่า/โหลดหนักบนเครื่องจริง และแก้บั๊ก rollback state; PR #11 merge เข้า main แล้ว (6f3e290)
- 2026-12-12 ปิดข้อค้างสุดท้ายของ M6: Portal expiry จริง (Wi-Fi 302 Login Required) + recovery หลัง Login ผ่าน; PR #10 merge เข้า main แล้ว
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
