/** @type {Record<string, { accent: string, playstyle: string, skillName: string, skillSummary: string, strength: string, weakness: string }>} */
export const presentation = {
  "berserker": {
    "accent": "#E85D52",
    "playstyle": "Offensive",
    "skillName": "Overpower",
    "skillSummary": "ATK +4 เมื่อ Base ATK ≤ 3 มิฉะนั้น +3",
    "strength": "ใช้สกิลถี่ ชดเชย ATK ต่ำ",
    "weakness": "ไม่มี Heal หรือ Target Control จากสกิล"
  },
  "gambler": {
    "accent": "#D977C7",
    "playstyle": "Burst",
    "skillName": "Jackpot",
    "skillSummary": "สุ่ม ATK Bonus +4 หรือ +5 โอกาสเท่ากัน",
    "strength": "Burst Damage สูง",
    "weakness": "Bonus ขึ้นกับการสุ่ม"
  },
  "vampire": {
    "accent": "#D84D72",
    "playstyle": "Sustain",
    "skillName": "Blood Strike",
    "skillSummary": "ATK +1; ฟื้น 1 HP หลังโจมตีเมื่อยังรอดและไม่ได้ใช้ Healing Potion ใน Action นั้น ตามกติกาที่จำลองไว้",
    "strength": "HP สูงและมี Heal",
    "weakness": "Bonus ATK ต่ำ"
  },
  "dark-knight": {
    "accent": "#9D8AE8",
    "playstyle": "Burst",
    "skillName": "Soul Sacrifice",
    "skillSummary": "ATK +5; สังเวย Item ที่เข้าเงื่อนไขเพื่อเพิ่มเป็น +6 และรับ 2 RP",
    "strength": "Burst สูง",
    "weakness": "ต้องเสีย Item เพื่อผลสูงสุด"
  },
  "assassin": {
    "accent": "#55C8A6",
    "playstyle": "Tactical",
    "skillName": "Nightfall",
    "skillSummary": "กลับหน้า Power Dice (7 − ค่าเดิม); ATK +3 หรือ +4 ถ้าการกลับหน้าทำให้ Base ATK ลดลง",
    "strength": "พลิกผลทอยได้",
    "weakness": "ต้องเลือกจังหวะ ไม่ได้เพิ่ม Base ATK เสมอ"
  },
  "dragon": {
    "accent": "#FF9B42",
    "playstyle": "AoE",
    "skillName": "Cataclysm",
    "skillSummary": "ก่อนทอย ล็อก Target 5 และ Power Dice 3–6; ATK +4; แบ่ง ATK เมื่อโจมตี 2 เป้าหมาย",
    "strength": "กดดันหลายเป้าหมาย",
    "weakness": "Damage ถูกแบ่ง"
  },
  "duelist": {
    "accent": "#5C9EFF",
    "playstyle": "Precision",
    "skillName": "Absolute Challenge",
    "skillSummary": "ก่อนทอย ล็อก Target 6 และ Power Dice 5–6; ATK +4",
    "strength": "เลือกเป้าหมายได้และ ATK สูง",
    "weakness": "HP เริ่มต้นต่ำ"
  },
  "witch": {
    "accent": "#B979E8",
    "playstyle": "Flexible",
    "skillName": "Enchantment",
    "skillSummary": "ATK +2; เปลี่ยน Item ปกติที่เข้าเงื่อนไขเป็น Heal 3 HP หรือ ATK +2",
    "strength": "ใช้ Inventory ยืดหยุ่น",
    "weakness": "ประโยชน์สูงสุดต้องมี Item"
  },
  "mage": {
    "accent": "#80CFEB",
    "playstyle": "Control",
    "skillName": "Time Rewind",
    "skillSummary": "ทอย Power Dice เพิ่ม 2 ครั้ง ใช้ค่าสูงสุดจาก 3 ครั้ง; ATK +5",
    "strength": "ลดความเสี่ยงทอยต่ำ",
    "weakness": "HP เริ่มต้นต่ำ"
  },
  "sniper": {
    "accent": "#4EC9D3",
    "playstyle": "Precision",
    "skillName": "Perfect Aim",
    "skillSummary": "ล็อก Base ATK 8; ATK +3; เลือก 1 จากคู่ต่อสู้ที่สุ่มได้สูงสุด 4 คน; ATK cap 13",
    "strength": "Damage สม่ำเสมอ",
    "weakness": "เลือกได้เฉพาะกลุ่มเป้าหมายที่สุ่มมา"
  },
  "engineer": {
    "accent": "#E3AD55",
    "playstyle": "Utility",
    "skillName": "Modular Upgrade",
    "skillSummary": "โจมตี ATK +4 เมื่อไม่ใช้ Item หรือ +3 พร้อมอัปเกรด Item; ใช้สกิลอัปเกรด Item ตอนป้องกันได้ตามกติกา",
    "strength": "Item มีประสิทธิภาพสูงขึ้น",
    "weakness": "ต้องมี Item เพื่อใช้ความสามารถเต็มที่"
  },
  "nomad": {
    "accent": "#DAB574",
    "playstyle": "Targeting",
    "skillName": "Compass Strike",
    "skillSummary": "เลือกคู่ต่อสู้ 1 คนจากระยะซ้าย/ขวาสูงสุด Target Dice +1 ในลำดับผู้รอดชีวิต; ATK +5 แบบไม่แบ่ง",
    "strength": "เลือกเป้าหมายและ Burst สูง",
    "weakness": "จำกัดตามระยะที่ทอยได้"
  },
  "illusionist": {
    "accent": "#9384FA",
    "playstyle": "Trickster",
    "skillName": "Mirror Reality",
    "skillSummary": "เลือก Target Rule เดิมหรือหน้าตรงข้าม (7 − ค่าเดิม); Base ATK คงเดิม; ATK +5",
    "strength": "เปลี่ยน Target Rule ได้",
    "weakness": "ทางเลือกขึ้นกับลูกเต๋า"
  },
  "puppeteer": {
    "accent": "#DA7795",
    "playstyle": "Comeback",
    "skillName": "King's Command",
    "skillSummary": "ล็อก Target 3 (HP สูงสุด); ATK +2 เมื่อ HP ≥ 11, +3 เมื่อ HP 6–10, +4 เมื่อ HP 1–5",
    "strength": "แข็งแกร่งขึ้นเมื่อ HP ต่ำ",
    "weakness": "ล็อก Target Rule"
  },
  "gladiator": {
    "accent": "#D4A15D",
    "playstyle": "Endurance",
    "skillName": "Blood and Glory",
    "skillSummary": "Passive: ATK +1 เมื่อเหลือ ≥2 Charges; Active: ใช้ 2 Charges ฟื้น 2 HP และ ATK +1",
    "strength": "มี Heal และ Passive ATK",
    "weakness": "ต้องสะสม 2 Charges"
  },
  "fortune-knight": {
    "accent": "#68D88B",
    "playstyle": "Item utility",
    "skillName": "Golden Blessing",
    "skillSummary": "สุ่มคู่ Doubles (2–5) สองครั้ง เลือกหนึ่งผล; ATK +4; ได้ Item ตามคู่ที่เลือกหากรอดและมีที่ว่าง",
    "strength": "การันตีเงื่อนไข Doubles สำหรับ Item",
    "weakness": "ผลสุ่มและ Inventory cap จำกัดประโยชน์"
  }
};
