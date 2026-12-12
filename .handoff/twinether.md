# Handoff: twinether
Updated: 2026-12-12 23:58 ICT

Branch: develop

## ขอบเขต
วางแผนและพัฒนา TwinEther (เดิม Dual WAN Manager): เอกสาร, roadmap M0–M10 และตัวแอป ไม่รวมโปรเจกต์อื่นใน workspace

## การตัดสินใจ
- สำคัญ UAC (ผู้ใช้สั่ง 2026-12-12): ก่อนเปิดทุกหน้าต่างต้องถาม "พร้อมกดไหม" บอกขั้นตอน/YesหรือNo/เวลารอให้ชัด และรอคำตอบว่าพร้อมก่อนเปิด รวม installer และ fixture; ไม่เปิดต่อจาก progress update ทันที; บันทึกถาวรใน CLAUDE.md แล้ว
- M9 รอบ Firewall/Metric 2026-12-12 ผู้ใช้อนุญาต failover/failback/watchdog พร้อมคืนครบ: ทำครบแล้วด้วยกฎ scoped เฉพาะ Agent HTTPS บน Wi-Fi; ถ้าทดสอบเปลี่ยนจริงเพิ่มต้องขอรอบใหม่
- M9 ผู้ใช้อนุมัติครบ 3 ข้อและสั่งทำ (2026-12-12): Helper ถือ Admin เฉพาะ Auto session/UAC ตอนเปิด; protected install path (เลือก NSIS per-machine ทั้งชุดใน Program Files); stop/owner หายคืน baseline ยกเว้น external conflict ไม่ทับ; ไม่ใช่อนุญาตทดสอบ Metric/Firewall รายรอบ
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
M9 ยังไม่ปิด: ผ่าน failover/failback, watchdog, UAC negative, Sleep/Resume และ kill Elevated Helper แล้วกู้ผ่านแอปจริงแล้ว; ยังเหลือ security/lifecycle และ regression

## ขั้นต่อไป
1. เลือกรอบ M9 ที่เหลือจาก checklist ใน docs/m9-design-th.md; รอบ kill Elevated Helper และกู้ผ่านแอปเสร็จแล้ว
2. เหลือ adversarial IPC จริง, Stop/Quit/Sleep ระหว่าง Switching, ถอดสาย/ISP ดับจริง, regression/checklist และ code signing ก่อนแจกจ่าย; TLS failure ที่แยกสาเหตุไม่ได้ยัง local_error ไม่สลับ
3. ก่อน UAC ทุกหน้าต่างถามพร้อมและรอคำตอบ บอก Yes/No/เวลารอ; ไม่มีคำตอบพร้อมค้างจากก่อนพัก; ยังไม่ commit M9

## สถานะ
- รอบ kill 23:55–23:58 ICT ผ่าน: สลับไป Ethernet, terminate เฉพาะ Elevated Helper หลังตรวจ path/PID/session, bridge แจ้ง HELPER_CLOSED และ journal ยัง valid. เปิดแอปใหม่เห็นปุ่มกู้และ Auto Off. กู้ผ่าน UI/UAC แล้วตรวจ Windows แยกว่า Wi-Fi45/Ethernet25 Automatic, route10/50, winner Wi-Fi, pending M8/M9=false และไม่มี TwinEther/Helper/UAC ค้าง
- Preflight 23:51 ICT แบบอ่านอย่างเดียว: Wi-Fi 45 / Ethernet 25 เปิด Automatic Metric ทั้งคู่ ต่างจาก manual 10/50 รอบ Sleep; route metric 10/50, winner Wi-Fi, pending M8/M9=false, ไม่มี TwinEther/Helper/consent ค้าง, hash Helper ที่ติดตั้งตรงไฟล์กำกับ และ Auto planner tests ผ่าน 2 เคส ยังไม่เริ่มรอบจริง
- Sleep รอบ 12:52–12:53 ผ่าน: หลับจริง 32.6s, suspend/resume ครบ, Auto paused 10s ไม่สลับ, cleanup ปิดแอปเอง exit 0, native fixture ok; ตรวจอิสระ Metric Wi-Fi 10/Ethernet 50, pending=false และไม่มี TwinEther/Helper ค้าง
- Fixture cleanup ใช้ Electron main quit พร้อม forced exit 5s และ timeout 10s; read-only และ Sleep จริงรอบล่าสุดผ่าน
- Sleep จริงรอบ 12:47–12:48 ผ่านการตรวจ Auto paused ค้าง 10s ไม่สลับ, suspend/resume ครบ, หลับ 32.05s; Wi-Fi 10/Ethernet 50 และ pending=false คืนครบ; fixture รายงาน ok แต่ app.close ค้างหลัง Sleep ต้องปิด PID owner เอง จึงแก้ cleanup แล้วและทดสอบซ้ำผ่าน 12:53; เหตุ page handle หลุดยังไม่ยืนยัน
- Fixture Sleep ใช้ Electron main เรียก backend ผ่าน webContents ของ window เดิมแทน Playwright page handle และบันทึก renderer-gone/destroyed/window-closed; read-only installed app เปรียบเทียบ API ทั้งสองได้ phase off ตรงกัน, eslint/syntax ผ่าน; ยังไม่ยืนยันหลัง Sleep จริง และสาเหตุ page หลุดยังไม่ยืนยัน
- รอบ Sleep 12:41: หลับจริง 35.5s, powerMonitor suspend/resume ครบ แต่ Playwright page ปิดหลังตื่น ขณะที่ Electron main ยังอยู่ จึงยังตรวจ Auto ไม่ได้; Metric Wi-Fi 10/Ethernet 50 กลับครบ pending=false และปิด owner PID ของ fixture แล้ว; ต้องหาสาเหตุ page หลุดและปรับ fixture ก่อนลองซ้ำ โดยถามพร้อมก่อน UAC ทุกครั้ง
- Lifecycle: แก้ startup onLost แย่ง cleanup/เปลี่ยน generation ทำให้กดNoค้างPaused; auto-service ให้ startจัดการเอง + auto-helper กัน callback childเก่า; Node98/typecheck/lint/buildผ่าน ติดตั้งใหม่ในProgramFilesแล้ว; กดNoจริง1540ms→Off, production timeout120080ms→Off, native late approval136818ms→UAC_TIMEOUT/exit14+grace15sไม่มีstate/Metricเปลี่ยน ผ่านครบ
- Sleep รอบแรก 12:29 ไม่ผ่านจาก event/NIC timing; แก้ fixture แล้วรอบ 12:53 ผ่าน ดูรายงาน docs/m9-lifecycle-sleep.local.json
- ตรวจล่าสุดก่อนพัก 12:34:15: Wi-Fi10/manual, Ethernet50/manual, route10/50, winnerWi-Fi, pending/autoPending=false; ไม่มี consent/Helper/TwinEther test process หรือ test Firewall rule ค้าง ค่าเดิมครบ; power planไม่ได้แก้
- 2026-12-12 11:30: develop HEAD=852ad00 ตรง origin/develop; local main=fc685ee ตาม branch -vv (behind origin/main 39); ยังไม่ fetch ยืนยัน remote ล่าสุด; M9 source/docs/tests/package config ยังไม่ commit
- M9: main-owned scheduler/controller + typed Health + UI/IPC + session Helper/สอง pipe/ACL/owner/heartbeat + baseline planner/journal/recovery ทำแล้ว; shared state.json v2 กัน Helper M8 เก่าเข้ามาทับ; Node98/Helper31/Probe17/Agent10, scoped ESLint/typecheck/build:win, UI mock M9/M8/M6+axe ผ่าน; live read-only Probe ทั้งสองเส้น success/source bound ผ่าน
- Packaged M9 read-only live ผ่าน: Internet/Portal สองเส้น, packet loss warmup, Start/Stop, navigation/theme/session/event continuity ไม่มี page error; Auto ปิดตลอด ไม่เปลี่ยน Metric/Firewall
- 2026-12-12 11:32 Admin จริงรอบที่ผู้ใช้อนุญาตผ่าน: installer exit0 ลง Program Files, hash/owner/ACL ผ่าน, session/UAC หนึ่งครั้ง backup Ethernet (Wi-Fi 10→140/effective150, Ethernet50/effective100) → preferred Wi-Fi (10/effective20) → stop; fresh bound HTTPS ผ่านทั้งสองครั้ง; ตรวจซ้ำ metric/automatic/route metric กลับ baselineครบ, winner Wi-Fi, pending/autoPending=false, stateหาย, Helper0; ไม่แก้ Firewall
- 2026-12-12 11:43–11:47 รอบที่ผู้ใช้อนุญาตผ่านครบ: installed app main/controller เวลาจริง auto failover Ethernet 42,375ms, auto failback Wi-Fi 142,089ms หลังปลดกฎ (รวม recovery120s+verify), heartbeat watchdog 14,562ms โดย owner ยังมีชีวิต, kill owner bridge แล้วคืนใน571ms โดยไม่ส่ง restore
- ปิดรอบตรวจอิสระ 11:47:40: Wi-Fi10/manual, Ethernet50/manual, route10/50, winnerWi-Fi, pending/autoPending=false, stateไม่มี, Helper0, ruleทดสอบ0; Firewall PersistentStore597 รายการ fingerprint+profile settings ก่อน/หลังตรงเดิม; รายงาน docs/m9-failover-result.local.json (ignored)
- พบ/แก้ connect-denied classification: WSAEACCES10013 เฉพาะ TCP connect หลัง bind สำเร็จเป็น network_failure/reason connect_denied; error เดียวกันที่ setup/bind ยังlocal_error; calibrationจริงก่อน/หลัง+regressionผ่าน และติดตั้ง Agent รุ่นแก้ใน Program Files แล้ว
- M9 ยังไม่ยืนยัน: adversarial IPC จริง, recovery หลังไฟดับ, Sleep/Stop/Quit ระหว่าง Switching, ถอดสาย/ISPดับจริง, signing; TLS failure ที่ native-tls แยกสาเหตุไม่ได้ยัง local_error ไม่สลับ
- M6: Portal expiry จริง (Wi-Fi 302 Login Required) + recovery ผ่าน ปิดแล้ว; M7: ตัวติดตั้ง/ถอน/ตัด PATH/ถอดสาย/DNS block ผ่านแล้ว (ยอมรับว่าไม่ทดสอบ VM สะอาด)
- M8: Helper + แอป + แพ็กใน installer ผ่านครบ; npm test 76 / helper test 22 / UI mock M8+M6 ผ่าน; แอปที่ติดตั้งคลิกจริง Yes/No ผ่าน; Metric เครื่องนี้กลับค่าเดิม (Wi-Fi ifIndex2 10/10, Ethernet ifIndex15 50/50, manual ทั้งคู่)
- ค้างอยู่: ถอดสายจริง, สลับหลาย Interface พร้อมกัน (เครื่องนี้มี 2); lint มี error 15 รายการเดิมใน .claude/worktrees/lore-twinether-12034c (นอกโค้ดโปรเจกต์)

## ไฟล์ที่แตะ
- Lifecycle: src/main/{auto-helper,auto-service}.ts + tests/auto-helper.test.mjs/auto-service.test.mjs แก้ UAC startup/stale child; scripts/verify-m9-lifecycle.mjs + verify-m9-sleep.ps1 ผ่าน S3/wake และ cleanup; CLAUDE.md กติกา UAC; docs/m9-design-th.md ยังต้องอัปเดตผลล่าสุด
- รอบ acceptance: scripts/verify-m9-failover.mjs + verify-m9-firewall.ps1 (finally cleanup/owner heartbeat/deadline/fingerprint), rust/network-probe/src/{failure,binding}.rs + network-agent/interface_probe.rs แยก connect_denied, docs/m9-design-th.md และ README หลักฐาน/ข้อค้าง
- M9: src/main/{auto-failover,auto-helper,auto-service,probe-scheduler}.ts + index.ts/route-control.ts, shared/preload, renderer Auto panel/hooks/CSS, rust/metric-helper/src/auto_*.rs + network-probe failure.rs/agent typed outcomes, electron-builder.yml, tests/auto-*.test.mjs+probe-scheduler, scripts/verify-m9-{ui,session}.mjs
- docs/m9-design-th.md: ร่าง scope/policy/state machine/session Helper/สอง Metric plans/recovery/UX/test gates; docs/project-brief-th-v2.md: ลิงก์แบบและแก้คำอธิบาย Connection เดิม
- rust/metric-helper/: Helper Admin (plan/state/win/main), rust/metric-spike/: Spike อ้างอิง
- src/main/route-control.ts, src/shared/backend.ts, src/preload/index.ts, src/main/index.ts: IPC เรียก Helper
- src/renderer/src/{components/route-panel.tsx,use-route-control.ts,lib/route-control.ts}: UI + ข้อความไทย
- docs/m8-design-th.md: ออกแบบ/ข้อค้นพบ/หลักฐานทดสอบ M8; tests/route-control.test.mjs, scripts/verify-m8-*.mjs

## คำสั่งที่ใช้บ่อย
- M9: npm run test:auto-ui; node --test tests/auto-failover.test.mjs tests/auto-service.test.mjs tests/probe-scheduler.test.mjs; scripts/verify-m9-session.mjs เปลี่ยน Metric จริงต้องขออนุญาตก่อนทุกครั้ง
- npm run spike:binding -- --list / --all --repeat 3 / --interface <GUID>: M5 CLI; CLI flag ยัง pending แบบ hardcoded; ผลตรวจ Gate จริงดู docs/m3-m5-acceptance-th.md
- npm run test:binding / test:probe / test:agent: CLI 5 / Shared Core 15 / Agent 10 tests; npm runner จัด GNU Toolchain adapter ให้อัตโนมัติ
- npm run test:ui: build + Edge mock UI/lifecycle/axe; npm run test:live: ตรวจ package M6 สองการ์ดจริง/configแยก
- M8: `npm run build:helper` (build + hash), `npm run test:helper` (22), `npm run test:route-ui` (UI mock); คลิกจริง `node scripts/verify-m8-app-click.mjs "C:/Users/iE4rthS/AppData/Local/Programs/twinether" decline|accept` (เปลี่ยน Metric จริง ต้องขออนุญาตก่อนทุกครั้ง); อ่านสถานะ `...\resources\metric-helper.exe status`
- npm run dev: เปิดแอประหว่างพัฒนา
- npm run lint / npm test: ตรวจโค้ดและ Node tests
- npm run build:unpack: build Agent + typecheck + renderer + Windows x64 unpacked; npm runner หา Cargo ให้
- ตัวแอปล่าสุด: dist/win-unpacked/TwinEther.exe; installer M9: dist/twinether-0.1.0-setup.exe (per-machine)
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
