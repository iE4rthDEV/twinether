# TwinEther — UX/UI refresh

ปรับหน้าหลัก M3 ให้เริ่มจากข้อมูลที่ใช้ตัดสินใจ แล้วค่อยเปิดรายละเอียดเพิ่ม โดยคง React, Tailwind CSS และ shadcn/ui เดิม

## สีจาก iEartHub

อ่าน CSS ของ [iearthub.vercel.app](https://iearthub.vercel.app/) วันที่ 2026-12-03:

| หน้าที่                      | สี                                |
| ---------------------------- | --------------------------------- |
| Brand / ปุ่มหลัก / ดาวน์โหลด | `#0052FF`                         |
| พื้นหลัง                     | `#FAFBFD`                         |
| พื้นการ์ด                    | `#FFFFFF`                         |
| เส้นแบ่ง                     | `#E2E9F6`                         |
| พื้นสีอ่อน                   | `#EDF4FF`                         |
| ข้อความหลัก / รอง / คำอธิบาย | `#1E1E1E` / `#4B4B4B` / `#6B6B6B` |

เพิ่มสีม่วงสำหรับอัปโหลดให้แยกจากดาวน์โหลด พร้อมเส้นประบนกราฟ ไม่พึ่งสีอย่างเดียว สีทั้งหมดรวมไว้เป็น CSS variables ใน `src/renderer/src/assets/main.css`

## ฟอนต์จาก iEartHub

ใช้คู่เดียวกับเว็บต้นทาง: **Noto Sans Thai Looped** เป็นฟอนต์หลัก น้ำหนัก 400/500/600/700 และ **Plus Jakarta Sans Variable** สำหรับโลโก้ ตัวเลข และข้อความเน้น โดยมีฟอนต์ไทยเป็น fallback ทั้งคู่ติดตั้งผ่าน Fontsource และ bundle ไปกับแอป เปิดออฟไลน์ได้โดยไม่เรียก Google Fonts

## โครงหน้าและเหตุผล

- แถบข้าง: ลิงก์ไปภาพรวมและการ์ดเครือข่าย แยกสถานะ Agent กับปุ่มเริ่มใหม่ออกจากงานหลัก
- สรุป: ดาวน์โหลด อัปโหลด และจำนวนการ์ดจริงที่ Windows รายงานว่าเชื่อมต่อ
- การรับส่งข้อมูล: ปุ่มเริ่ม/หยุดหนึ่งจุด กราฟแยกแต่ละการ์ดสูงสุด 5 นาที การ์ดเดียวใช้พื้นที่กราฟด้านขวาเมื่อหน้าต่างกว้าง
- การ์ดเครือข่าย: checkbox เลือกติดตาม ป้ายสถานะ และเปิด/ซ่อน IP ต่อการ์ด
- การ์ดระบบและการ์ดเสมือน: พับไว้ก่อน พร้อมคำอธิบายที่เปิดด้วยเมาส์หรือคีย์บอร์ด
- หน้าต่างแคบ: แถบข้างย้ายขึ้นบน กราฟและการ์ดเรียงลง ไม่มีการเลื่อนแนวนอน

ใช้ [UI/UX Pro Max](https://github.com/nextlevelbuilder/ui-ux-pro-max-skill) ช่วยวิเคราะห์ design system, product patterns, React effects และตรวจ UX/accessibility โดยปรับคำแนะนำให้ตรงกับ desktop monitor และใช้สีของ iEartHub ตามคำขอ ไม่ใช้โครง landing page หรือ palette อัตโนมัติที่ไม่ตรงกับแอป

## Animation

ใช้ [Motion for React](https://motion.dev/docs/react) สำหรับการปรากฏของส่วนสรุปและกราฟผ่าน opacity/transform จังหวะสั้น ไม่บล็อกปุ่มระหว่างเคลื่อนไหว รองรับ `prefers-reduced-motion` ทั้ง MotionConfig และ CSS

กราฟไม่ animate จุดทุกวินาที เพื่อให้ค่าที่อ่านตรงกับ sample จริง ปุ่มกำลังทำงานมีข้อความและไอคอนหมุน; เมื่อ Reduce Motion เปิด ไอคอนหยุดหมุนแต่ข้อความยังบอกสถานะ

## ความหมายข้อมูล

- เชื่อมต่อจาก Windows ไม่ได้ยืนยันว่าออกอินเทอร์เน็ตได้ และการรีเฟรชเป็นการอัปเดตรายการ/สถานะการ์ด
- Mbps เป็น traffic ของการ์ด ไม่ใช่ speed test
- ค่าไม่พร้อมใช้แสดง `—` ไม่เปลี่ยนเป็น `0` ค่ารวมแสดงเมื่อทุกการ์ดที่ติดตามส่งค่า live ครบ
- ไม่สร้างตัวเลขหรือกราฟตัวอย่างในแอปจริง เมื่อหยุดติดตามจะไม่แสดงค่าค้างเป็นค่าปัจจุบัน
- แสดงข้อความภาษาไทยในสถานะว่าง กำลังโหลด และข้อผิดพลาด; การบันทึก selection ล้มเหลวจะคงรายการเดิม

## การตรวจรอบนี้

- TypeScript/build, ESLint และ Node tests เดิม 9 เคสผ่าน
- Electron กับ Ethernet จริง: Start/Stop, รับ Mbps, เปิด/ซ่อน IP, accordion รายการระบบ และ Reduce Motion ผ่าน
- ย่อหน้าต่างจริง 1024, 768, 375 px: ไม่พบ horizontal overflow
- UI จำลองสองการ์ด: การ์ดหนึ่ง offline อีกการ์ดยังมีข้อมูล และค่ารวมไม่แสดงตัวเลขที่ขาดข้อมูล ผ่าน
- UI จำลอง: ไม่เลือกการ์ด, ไม่มีการ์ด, discovery ล้มเหลว, Agent unavailable และบันทึก selection ไม่สำเร็จ ผ่าน
- axe WCAG A/AA ที่ 1440, 1024, 768, 375 px ไม่พบ violations ในสถานะสองการ์ดที่ตรวจ (ไม่ใช่การรับรอง accessibility ครบทุกกรณี)

การเทียบ Task Manager, การลอง Wi-Fi สองการ์ดจริง และการใช้งานครบหนึ่งสัปดาห์ยังเป็นงานตรวจ Release 1 เดิม

## Health Bento และ Tooltip (2026-12-04)

- ตาม feedback ล่าสุด ย้าย Gateway/DNS/Internet กลุ่ม Health Bento กลับมาอยู่เหนือกราฟ; เพิ่มความสูงกราฟเป็น 190–230px ตามขนาดหน้าต่าง ให้ Traffic เป็นส่วนหลัก
- Bento ใช้สามคอลัมน์บนการ์ดกว้าง; การ์ดแคบเปลี่ยนเป็นสองคอลัมน์และให้ Internet เต็มแถว และหนึ่งคอลัมน์เมื่อพื้นที่แคบมาก
- คำอธิบาย Gateway/DNS/Internet เปิดจากชื่อพร้อมไอคอน Help; ปุ่ม IP, Restart Agent, Theme และ System Interface Help ใช้ Radix Tooltip แทน native title/custom popup เดิม
- Tooltip มีพื้นหลังตาม Light/Dark, Portal ป้องกันการตัดขอบ, Collision Handling, Hoverable Content, Keyboard Focus และ Escape; ไม่เปลี่ยนขนาดปุ่มธีมหรือ Monitoring Session
- lint/typecheck/build/package ผ่าน; axe สองธีมที่ 1440/1024/768, ลำดับ Bento ก่อนกราฟ, Tooltip Focus/Hover/Escape/สีพื้น/ขอบหน้าต่าง และปุ่ม IP ผ่าน
- packaged Ethernet รับ Gateway/DNS/Internet และ Traffic จริงต่อเนื่องระหว่างสลับธีม; ภาพ docs/screenshots/health-bento-light.png และ health-bento-dark.png

## สลับโหมดสว่าง / มืดในแอปเดียว

ใช้สวิตช์มุมขวาบน ไม่ต้องแยกตัวแอปตามธีมแล้ว ทั้งสองโหมดใช้ขนาดตัวอักษรที่ปรับให้อ่านชัดเหมือนกัน: ข้อความสำคัญ 14 px ขึ้นไป ข้อความประกอบขั้นต่ำ 12 px และแกนกราฟ 12 px พร้อมพื้นที่เผื่อตัวเลขทศนิยม

- ถ้ายังไม่มีค่าที่บันทึกไว้ เปิดตามโหมดของ Windows
- เลือกเองแล้วจำใน localStorage ของแอปด้วยคีย์ `twinether.theme`; ค่าที่ไม่ถูกต้องจะกลับไปใช้โหมดของ Windows
- ตั้งธีมก่อน React mount เพื่อลดการกะพริบตอนเปิด สลับสีทั้งหน้าพร้อมกัน ไม่ปล่อย hover transition ผสมสี Light/Dark ระหว่างเปลี่ยนธีม
- ปุ่มเป็น `role="switch"` ชื่อ “โหมดมืด” พร้อม `aria-checked` กดได้ด้วยเมาส์ Space และ Enter
- เปลี่ยนเฉพาะ CSS tokens กับสถานะของสวิตช์ ไม่ remount ส่วนติดตาม จึงไม่หยุด Agent หรือทิ้ง session/ประวัติกราฟ
- ถ้าบันทึกค่าไม่ได้ ยังสลับโหมดรอบปัจจุบันได้ พร้อมข้อความบอกว่าจำไว้ครั้งหน้าไม่ได้
- รองรับ Reduce Motion; รุ่นล่าสุดใช้ `npm run build:unpack -- --config.directories.output=dist/theme-switch` และเปิด `dist/theme-switch/win-unpacked/TwinEther.exe` (ต้องมี Cargo ใน PATH)

Light ใช้ข้อความรอง `#344054` / `#536176`; Dark ใช้พื้น `#0D1420` การ์ด `#161F30` และข้อความ `#EEF3FF` / `#CBD5E7` / `#A5B2C8` แยกสีน้ำเงินสำหรับข้อความ/กราฟออกจากสีน้ำเงินปุ่มที่จับคู่กับตัวอักษรขาว

รอบสวิตช์ตรวจ UI จำลองผ่าน: ค่าเริ่มต้นตามระบบ, จำค่าหลัง reload, Space/Enter, สลับเร็ว, storage ล้มเหลว, Reduce Motion และ axe A/AA ทั้ง Light/Dark ที่ 1440/1024/768/375 px ไม่พบ violations ในสถานะที่ตรวจ

ทดสอบ packaged .exe ล่าสุดแล้ว: สลับธีมระหว่าง Ethernet live ยังคง session เดิมและรับ sample ต่อเนื่อง ปิด/เปิดแอปใหม่ยังจำโหมดได้ ไม่พบ font errors หรือ page errors ภาพล่าสุด: [Light](screenshots/theme-switch-light.png) / [Dark](screenshots/theme-switch-dark.png)
