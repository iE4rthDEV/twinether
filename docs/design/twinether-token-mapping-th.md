# TwinEther UI: semantic token mapping และข้อกำหนดตั้งต้น

สถานะ: ข้อเสนอสำหรับออกแบบและวางแผน ไม่ใช่การเปลี่ยน UI ที่ใช้งานอยู่ วันที่ 2026-12-18

## ขอบเขตและหลักฐาน

เอกสารนี้ใช้คู่กับ [Discord UI Design Tokens](discord-design-tokens.md) ซึ่งเก็บ CSS ที่พบในเว็บไซต์สาธารณะของ Discord แยกจากข้อเสนอของ TwinEther ห้ามนำการมีชื่อ token ใน stylesheet ไปยืนยันว่า Discord client ใช้ token นั้นจริงหรือใช้ในสถานะใด การ mapping ด้านล่างเป็นการจัดบทบาทของ TwinEther ไม่ใช่ความสัมพันธ์ alias ใน Discord

แหล่ง TwinEther: [CSS ปัจจุบัน](../../src/renderer/src/assets/main.css), [theme](../../src/renderer/src/lib/theme.ts), [theme switch](../../src/renderer/src/components/theme-switch.tsx), [UX refresh](ux-refresh-th.md), และ [README](../../README.md). Blueprint ที่ผู้ใช้ให้เป็นข้อเสนอ ไม่ใช่หลักฐานว่าฟีเจอร์มีอยู่แล้ว

## Schema และ taxonomy

แต่ละรายการควรมี `raw name`, `raw value`, ประเภท, selector/scope, state, source และสถานะหลักฐาน แยก raw declaration ที่ตรวจพบออกจาก `proposed semantic role` ที่ทีมตั้งขึ้น ค่า alias เก็บนิพจน์เดิมและ resolve เฉพาะเมื่อทราบ cascade และ context ที่เกี่ยวข้อง ครอบคลุมหมวด color, typography, spacing, sizing, border, elevation/opacity, motion, responsive/layering, semantic และ component/state คำว่า Verified หมายถึงตรวจพบ declaration ใน source ไม่ได้ยืนยันการนำไปใช้ใน runtime

ลำดับชั้นที่เสนอ: **primitive** (ค่าพื้นฐาน) → **semantic** (ความหมาย เช่น surface หรือ text) → **component/state** (เช่น button hover) ต้องคง theme และ state แยกกัน ชื่อ semantic ด้านล่างเป็นชื่อที่เสนอ ไม่ใช่ raw token จาก Discord หรือคำสั่งให้เปลี่ยนชื่อโค้ดทันที

## Mapping จาก CSS ของ TwinEther

| บทบาทที่เสนอ | Raw token ใน TwinEther | Light | Dark | หมายเหตุ |
|---|---|---|---|---|
| `surface.canvas` | `--bg` | `#fafbfd` | `#0d1420` | พื้นหลัก |
| `surface.panel` | `--solid` | `#fff` | `#161f30` | พื้นการ์ด |
| `surface.subtle` | `--tint` | `#edf4ff` | `#1d2e4b` | พื้นรอง |
| `text.primary` | `--ink` | `#1e1e1e` | `#eef3ff` | ข้อความหลัก |
| `text.secondary` | `--ink-2` | `#344054` | `#cbd5e7` | ข้อความรอง |
| `text.muted` | `--ink-3` | `#536176` | `#a5b2c8` | ข้อความประกอบ |
| `border.default` | `--line` | `#e2e9f6` | `#2a3b55` | แยกจากขอบ control |
| `brand.content` | `--brand` | `#0052ff` | `#8ab1ff` | ข้อความหรือจุดเน้น ไม่ใช่พื้นปุ่มเสมอ |
| `action.primary.background` | `--action` | `#0052ff` | สืบทอด `#0052ff` | ไม่ถูก override ใน dark |
| `action.primary.foreground` | `--brand-contrast` | `#fff` | สืบทอด `#fff` | จับคู่กับพื้นปุ่มจริง |
| `action.primary.hover` | `--action-hover` | `#0043d1` | สืบทอด `#0043d1` | แยกจาก `--brand-hover` |
| `status.success` | `--success` | `#157347` | `#a3edc3` | ต้องมีข้อความหรือรูปทรงบอกสถานะด้วย |
| `status.warning` | `--warning` | `#946200` | `#f4ce83` | อย่าเทียบ unknown เป็น failure |
| `status.error` | `--destructive` | `#b91c1c` | `#fda4a4` | ใช้ตามความหมายข้อผิดพลาดจริง |
| `tooltip.surface` / `tooltip.text` | `--tooltip-bg` / `--tooltip-ink` | `var(--solid)` / `var(--ink)` | alias เดิม resolve ตาม dark | อย่า flatten โดยทิ้ง scope |

สีหลักปัจจุบัน `#0052ff` เป็น baseline; `#0063ff` และ `#1d72fe` ใน blueprint เป็นตัวเลือก ยังไม่ใช่การตัดสินใจเปลี่ยนสี Dark เป็นจุดเน้นในการออกแบบ แต่การเริ่มต้นใช้งานปัจจุบันยังตามค่าที่บันทึกหรือ Windows ไม่ได้เปลี่ยนเป็นบังคับ Dark

ฟอนต์ baseline คือ Noto Sans Thai Looped สำหรับข้อความ และ Plus Jakarta Sans Variable สำหรับ display ตาม [UX refresh](ux-refresh-th.md) ซึ่งระบุว่าติดตั้งและ bundle สำหรับใช้ออฟไลน์ไว้แล้ว ต้องตรวจตัวอักษรไทยและตัวเลขจริงก่อนเสนอเปลี่ยน

## ตัวอย่างความสัมพันธ์จากหลักฐาน Discord

รายการต่อไปนี้เป็นการเทียบบทบาทที่อาจใช้พิจารณา ไม่ได้ยืนยันว่า selector ถูกใช้งานในหน้าใดหรือเป็น component ของ client. ดู raw declaration และ offset จาก [Discord token inventory](discord-design-tokens.md).

| หลักฐานใน Discord website asset | ข้อเสนอสำหรับ TwinEther | สถานะ |
|---|---|---|
| `--focus-ring: 0 0 0 3px var(--focus-border)` ที่ `:root`; `--focus-border: #00b0f4` | คง focus indicator ที่มองเห็นได้ โดยเริ่มจาก `:focus-visible` ปัจจุบัน | รูปแบบการอ้างอิงตรวจพบ; การใช้จริงและ contrast ของ Discord ยังไม่ตรวจ |
| `--page-gutter: 24px` ที่ `:root` และ `40px` ที่ `@media screen and (min-width:768px)` | จัด spacing ตามพื้นที่หน้าต่างและความหนาแน่นของ dashboard | ค่าใน website ตรวจพบ; ไม่ใช่คำสั่งให้คัดลอก breakpoint |
| `--button-hover-shadow: 0 8px 15px var(--opacity-black-20)` | กำหนด feedback ของปุ่มให้ชัดโดยไม่พึ่ง hover อย่างเดียว | ชื่อบ่งชี้บทบาท แต่ยังไม่ตรวจ selector ที่ใช้งาน |
| `--icon-button-radius: 14px` | พิจารณา radius ในระดับ component หลังตรวจ target size | ตรวจพบค่า แต่ยังไม่ยืนยัน usage |

## ผลตรวจหลังสกัด

- **Naming collision:** inventory พบ 1,124 ชื่อที่มี raw value ต่างกันใน declarations ที่เก็บ ชื่อเดียวกันอาจ override ตาม theme หรือ media query ได้ จึงต้องตรวจ selector และ cascade ก่อนจัดเป็นความขัดแย้งจริง ตัวอย่าง `--page-gutter` เปลี่ยนตาม media query เป็น responsive override ไม่ใช่ข้อผิดพลาดโดยอัตโนมัติ
- **Semantic inconsistency ที่เสี่ยงในการ mapping:** `--brand` และ `--action` ของ TwinEther มีค่าเท่ากันใน Light แต่แยกค่าใน Dark การ merge สองบทบาทเพราะค่า Light เท่ากันจะทำให้สีปุ่ม Dark ผิด; `--tooltip-bg` เป็น alias ไม่ควรตัดความสัมพันธ์กับ theme ทิ้ง
- **Accessibility:** ผล contrast ด้านล่างเป็นเพียงคู่สีทึบที่เลือก ยังไม่รวม overlay, สีกราฟและการตรวจ component ที่ render จริง ไม่สามารถสรุป WCAG compliance ทั้งแอปจากตัวเลขเหล่านี้ได้
- **Component-state coverage:** การตรวจชื่อ state ใน scope ของ custom property ยังไม่ใช่การตรวจ CSS declarations และ DOM usage ทั้งหมด จึงยังยืนยันไม่ได้ว่า Discord มีหรือขาด hover, focus, disabled หรือ state อื่น ตาราง state ด้านล่างเป็นเป้าหมายของ TwinEther
- **ขอบเขต Impeccable:** ใช้แนวตรวจ theming และ accessibility จาก audit playbook กับเอกสารและ source ที่เกี่ยวข้อง ไม่ได้รัน full rendered UI audit หรือให้คะแนนทั้งแอปในรอบเอกสารนี้

## Component และ state ที่ต้องครอบคลุมในการออกแบบ

| Component | State ที่ต้องกำหนดหรือทดสอบ | ข้อกำหนด |
|---|---|---|
| ปุ่มและ navigation | default, hover, focus-visible, pressed, selected, disabled, pending | ปุ่ม icon มีชื่อที่ screen reader อ่านได้; selected ไม่พึ่งสีอย่างเดียว |
| สวิตช์ธีม | light/dark, focus, persistence success/failure | คง `role=switch`, `aria-checked`, การแจ้งบันทึกไม่สำเร็จ และ session ปัจจุบัน |
| การ์ด network / health | live, loading, stale, unknown, unavailable, error | แยกสถานะ link, gateway, DNS และ internet; ไม่ตี unknown เป็นสำเร็จหรือล้มเหลว |
| กราฟ traffic | live, stopped, empty, missing sample, narrow | แยก upload/download ด้วยมากกว่าสี; ไม่แสดงข้อมูลค้างเหมือน live |
| ควบคุม route | available, confirmation, pending, success, denied, failure, recovery | แสดงผลตามขอบเขต Windows และสถานะ helper ที่มีจริง; UAC เป็นขั้นตอนแยก |
| tooltip / form | focus, hover, escape, invalid, disabled | ป้ายชัด ใช้ keyboard ได้ และแจ้ง error ใกล้ input |

ตารางนี้เป็น coverage เป้าหมาย ไม่ใช่ข้ออ้างว่าทุก state มี implementation แล้ว custom titlebar, โครงหน้าใหม่ และ library เพิ่มเติมใน blueprint ยังเป็นข้อเสนอ ไม่ใช่งานที่รอบนี้อนุมัติให้ทำ

## Accessibility: ผลคำนวณคู่สี baseline

คำนวณ WCAG relative luminance จากสีทึบที่ระบุใน CSS โดยสมมติ foreground วางบน background ตรง ๆ ไม่มี opacity/overlay; 4.5:1 เป็นเกณฑ์ทั่วไปสำหรับข้อความปกติ แต่ผลนี้ไม่รับรองทั้งหน้าและไม่ได้ตรวจการประกอบชั้นสีหรือขนาดตัวอักษรจริง

| Foreground | Background | อัตราส่วน | บริบทที่ต้องตรวจต่อ |
|---|---|---:|---|
| `#fff` | `#0052ff` | 5.75:1 | ปุ่ม action default |
| `#fff` | `#0043d1` | 7.71:1 | ปุ่ม action hover |
| `#8ab1ff` | `#0d1420` | 8.62:1 | brand content บน canvas dark |
| `#eef3ff` | `#161f30` | 14.85:1 | ข้อความหลักบน panel dark |
| `#a5b2c8` | `#161f30` | 7.70:1 | ข้อความรองบน panel dark |
| `#536176` | `#fff` | 6.29:1 | ข้อความรองบน panel light |
| `#157347` | `#eaf7ef` | 5.33:1 | success บน tint light |
| `#946200` | `#fff7e6` | 4.92:1 | warning บน tint light |
| `#b91c1c` | `#fff1f1` | 5.89:1 | error บน tint light |

คู่สีเหล่านี้เป็นการตรวจเชิงตัวเลขของคู่ที่เลือก ไม่ยืนยันว่าทุก component ใช้คู่นี้จริง ต้องตรวจ focus indicator, non-text contrast, disabled, chart, transparency, keyboard และ screen reader กับ UI ที่ render จริงเพิ่มเติม รวมถึง `prefers-reduced-motion`

## ข้อจำกัดด้านข้อมูล network

- Traffic Mbps เป็นข้อมูลของ interface ไม่ใช่ผล speed test และอาจรวม traffic จากแอปอื่นหรือ Windows filters ตาม README
- Packet loss ที่มีอยู่ตรวจ gateway ไม่ใช่การรับรองคุณภาพอินเทอร์เน็ตทั้งเส้น ค่า unknown และ local error ต้องไม่กลายเป็น failure
- การเลือก route อยู่ในขอบเขต Windows/helper ที่โปรเจกต์รองรับ คำว่า Speedify ใน blueprint ไม่ยืนยันการรวม bandwidth หรือการกระจาย traffic แบบบริการภายนอก
- การทดสอบจริงที่เปลี่ยน Interface Metric หรือ Firewall ต้องได้รับอนุญาตเป็นรายรอบและคืนค่าเดิม; ทุก UAC ต้องถามความพร้อมแยกก่อน

## แผนดำเนินงานหลังเอกสารนี้

1. ตรวจข้อเสนอและหลักฐานร่วมกัน แล้วเลือกปัญหา UI ที่ต้องแก้จริง โดยรักษา theme preference และพฤติกรรม monitoring
2. ออกแบบ component และหน้าจอตาม state ด้านบน; แยกสิ่งที่ทำได้ในระบบปัจจุบันออกจากฟีเจอร์อนาคต
3. หากงานรื้อทั้งแอปยังมีการตัดสินใจที่พึ่งกันหลายช่วง ให้พิจารณา wayfinder; เมื่อขอบเขตพัฒนาชัดและต้องส่งต่อหลายช่วง จึงพิจารณา spec และ tickets
4. ก่อนส่ง UI จริง ตรวจ keyboard, screen reader, focus, contrast ทั้งสองธีม, reduced motion, หน้าต่างขนาดต่าง ๆ และ network states ตามความเสี่ยง โดยไม่เปิด UAC หรือเปลี่ยน network settings โดยพลการ

## ทิศทางภาพที่เลือกจาก prototype

เลือกโทน B ซึ่งได้แรงบันดาลใจจาก GO Fast: พื้นเกือบดำ การ์ดเทาเข้ม ข้อความสีขาว และสีน้ำเงินเป็นจุดเน้น โดยคง Light theme ไว้ด้วย นี่เป็นทิศทางภาพที่เลือกใน prototype ไม่ใช่ token ที่สกัดจาก GO Fast หรือข้อสรุปว่าทุกหน้าของ UI ใหม่ออกแบบเสร็จแล้ว ดูตัวอย่างได้ที่ [prototype](../../src/renderer/prototype/twinether-ui-prototype.html).
