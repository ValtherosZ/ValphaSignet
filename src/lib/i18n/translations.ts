/**
 * Bilingual (English / Thai) UI string dictionaries for ValphaSignet.
 *
 * Coverage philosophy: high-traffic strings only — navigation, page titles,
 * primary buttons, key empty states. Dynamic content (news headlines, stock
 * names, API error messages, alert rule symbols) stays in English by design
 * since Finnhub/TradingView return English-language data.
 *
 * Keys are namespaced by surface for grep-ability:
 *   nav.*        — sidebar navigation items
 *   section.*    — sidebar group labels
 *   page.<x>.*   — page-level title + description per route
 *   action.*     — common verbs (Cancel, Save, Delete, …)
 *   state.*      — empty/loading/error states
 *   kpi.*        — analytics KPI labels
 *   settings.*   — settings page labels
 */
export type Lang = 'en' | 'th';

export const LANGS: Lang[] = ['en', 'th'];

export const messages: Record<Lang, Record<string, string>> = {
	en: {
		// --- Navigation ---
		'nav.dashboard': 'Dashboard',
		'nav.wallet': 'Wallet',
		'nav.analytics': 'Analytics',
		'nav.watchlist': 'Watchlist',
		'nav.tradeHistory': 'Trade History',
		'nav.alerts': 'Alerts',
		'nav.calendar': 'Calendar',
		'nav.calculator': 'Calculator',
		'nav.news': 'News',
		'nav.notifications': 'Notifications',
		'nav.settings': 'Settings',
		'nav.signOut': 'Sign out',
		'nav.searchPlaceholder': 'Search stocks…',

		// --- Sidebar sections ---
		'section.navigation': 'Navigation',
		'section.tools': 'Tools',
		'section.system': 'System',

		// --- Brand ---
		'brand.tagline': 'Pro Trading',

		// --- Page: Analytics ---
		'page.analytics.title': 'Analytics',
		'page.analytics.subtitle': 'Performance, risk, and benchmark-relative returns',
		'page.analytics.empty.title': 'No performance history yet',
		'page.analytics.empty.body': 'Add a deposit or close a trade to start building the equity curve that powers these metrics.',
		'page.analytics.empty.cta': 'Go to Wallet',

		// --- Page: Wallet ---
		'page.wallet.title': 'Wallet',
		'page.wallet.accountGrowth': 'Account Growth',
		'page.wallet.accountGrowth.subtitle': 'Daily contributions and realized P&L (last 90 days)',
		'page.wallet.holdings': 'Holdings',
		'page.wallet.holdings.empty': 'No positions yet. Use the "New Trade" button to add one.',
		'page.wallet.cash': 'Cash',
		'page.wallet.deposit': 'Deposit',
		'page.wallet.set': 'Set',
		'page.wallet.setBalance': 'Set Balance',
		'page.wallet.amount': 'Amount',
		'page.wallet.note': 'Note (optional)',

		// --- Page: Alerts ---
		'page.alerts.title': 'Alerts',
		'page.alerts.subtitle': 'Price rules evaluate every minute during market hours (9:30–16:00 ET). Fundamentals checked daily.',
		'page.alerts.newRule': 'New Rule',
		'page.alerts.yourRules': 'Your rules',
		'page.alerts.activeRules': 'Active rules',
		'page.alerts.paused': 'Paused',
		'page.alerts.totalTriggers': 'Total triggers',
		'page.alerts.active': 'Active',
		'page.alerts.pause': 'Pause',
		'page.alerts.resume': 'Resume',
		'page.alerts.delete': 'Delete',
		'page.alerts.empty.title': 'No rules yet',
		'page.alerts.empty.body': 'Create one to get notified on price moves, RSI, and more.',

		// --- Page: Watchlist ---
		'page.watchlist.title': 'Watchlist',
		'page.watchlist.subtitle': "Track stocks you're watching — live prices, no position required.",
		'page.watchlist.searchPlaceholder': 'Search symbol to track (e.g. AAPL, Tesla)…',
		'page.watchlist.empty': 'No tracked stocks yet — search above to add one.',

		// --- Page: Notifications ---
		'page.notifications.title': 'Notifications',
		'page.notifications.empty': "You're all caught up.",
		'page.notifications.markAllRead': 'Mark all read',

		// --- Page: Settings ---
		'page.settings.title': 'Settings',
		'page.settings.subtitle': 'Manage your account and preferences.',
		'page.settings.language': 'Language',
		'page.settings.language.subtitle': 'Select your preferred dashboard language',
		'page.settings.account': 'Account',
		'page.settings.account.subtitle': 'Sign out of your session on this device.',
		'page.settings.billing': 'Billing',
		'page.settings.billing.subtitle': 'Manage your subscription and payment method.',
		'page.settings.billing.plan': 'Current plan',
		'page.settings.billing.manage': 'Manage billing',
		'page.settings.billing.manage.hint': 'Update your card, switch plans, or cancel anytime.',
		'page.settings.billing.upgrade': 'Upgrade to Premium',
		'page.settings.billing.upgraded': 'Subscription updated — welcome aboard!',
		'page.settings.billing.nostripe.title': 'No billing profile',
		'page.settings.billing.nostripe': 'No Stripe billing profile exists for this account yet. Contact support if you believe this is a mistake, or subscribe via Pricing to create one.',

		// --- Common actions ---
		'action.cancel': 'Cancel',
		'action.save': 'Save',
		'action.saving': 'Saving…',
		'action.delete': 'Delete',
		'action.deleteEverything': 'Delete everything',
		'action.deleting': 'Deleting…',
		'action.reset': 'Reset',
		'action.read': 'Read',
		'action.dismiss': 'Dismiss',
		'action.retry': 'Retry',
		'action.close': 'Close',
		'action.add': 'Add',
		'action.done': 'Done',
		'action.create': 'Create',

		// --- Banner ---
		'banner.breaking': 'Breaking',

		// --- Reset dialog ---
		'reset.title': 'Reset All Data',
		'reset.subtitle': 'This action cannot be undone',
		'reset.confirm': 'Type RESET to confirm',
		'reset.warning': 'Will permanently delete',
		'reset.allTrades': 'All closed trades',
		'reset.allPositions': 'All open positions',
		'reset.allEntries': 'All balance entries',
		'reset.cashKept': 'Cash balance is kept',
		'reset.success.title': 'Data reset complete',
		'reset.success.cashKept': 'Cash balance kept.',

		// --- KPI labels ---
		'kpi.totalReturn': 'Total Return',
		'kpi.sharpe': 'Sharpe',
		'kpi.winRate': 'Win Rate',
		'kpi.maxDrawdown': 'Max Drawdown',
		'kpi.cagr': 'CAGR',
		'kpi.profitFactor': 'Profit Factor',
		'kpi.allTime': 'all time'
	},

	th: {
		// --- การนำทาง ---
		'nav.dashboard': 'แดชบอร์ด',
		'nav.wallet': 'กระเป๋าเงิน',
		'nav.analytics': 'วิเคราะห์',
		'nav.watchlist': 'รายการติดตาม',
		'nav.tradeHistory': 'ประวัติการซื้อขาย',
		'nav.alerts': 'การแจ้งเตือน',
		'nav.calendar': 'ปฏิทิน',
		'nav.calculator': 'เครื่องคำนวณ',
		'nav.news': 'ข่าว',
		'nav.notifications': 'การแจ้งเตือน',
		'nav.settings': 'ตั้งค่า',
		'nav.signOut': 'ออกจากระบบ',
		'nav.searchPlaceholder': 'ค้นหาหุ้น…',

		// --- หมวดหมู่แถบข้าง ---
		'section.navigation': 'การนำทาง',
		'section.tools': 'เครื่องมือ',
		'section.system': 'ระบบ',

		// --- แบรนด์ ---
		'brand.tagline': 'การเทรดระดับโปร',

		// --- หน้า: วิเคราะห์ ---
		'page.analytics.title': 'วิเคราะห์',
		'page.analytics.subtitle': 'ผลการดำเนินงาน ความเสี่ยง และผลตอบแทนเทียบกับ benchmark',
		'page.analytics.empty.title': 'ยังไม่มีประวัติผลการดำเนินงาน',
		'page.analytics.empty.body': 'เติมเงินหรือปิดการซื้อขายเพื่อเริ่มสร้างกราฟมูลค่าที่ใช้คำนวณเมทริกเหล่านี้',
		'page.analytics.empty.cta': 'ไปยังกระเป๋าเงิน',

		// --- หน้า: กระเป๋าเงิน ---
		'page.wallet.title': 'กระเป๋าเงิน',
		'page.wallet.accountGrowth': 'การเติบโตของบัญชี',
		'page.wallet.accountGrowth.subtitle': 'เงินฝากและกำไร/ขาดทุนรายวัน (90 วันล่าสุด)',
		'page.wallet.holdings': 'พอร์ตการถือหุ้น',
		'page.wallet.holdings.empty': 'ยังไม่มีพอร์ต ใช้ปุ่ม "เปิดออเดอร์" เพื่อเพิ่ม',
		'page.wallet.cash': 'เงินสด',
		'page.wallet.deposit': 'ฝาก',
		'page.wallet.set': 'ตั้งค่า',
		'page.wallet.setBalance': 'ตั้งยอดเงิน',
		'page.wallet.amount': 'จำนวน',
		'page.wallet.note': 'หมายเหตุ (ไม่บังคับ)',

		// --- หน้า: การแจ้งเตือน ---
		'page.alerts.title': 'การแจ้งเตือน',
		'page.alerts.subtitle': 'กฎราคาตรวจทุกนาทีระหว่างเวลาการซื้อขาย (9:30–16:00 ET). ข้อมูลพื้นฐานตรวจทุกวัน',
		'page.alerts.newRule': 'สร้างกฎใหม่',
		'page.alerts.yourRules': 'กฎของคุณ',
		'page.alerts.activeRules': 'กฎที่เปิดใช้งาน',
		'page.alerts.paused': 'กฎที่หยุดไว้',
		'page.alerts.totalTriggers': 'รวมการทำงาน',
		'page.alerts.active': 'เปิดอยู่',
		'page.alerts.pause': 'หยุดชั่วคราว',
		'page.alerts.resume': 'เปิดใช้ต่อ',
		'page.alerts.delete': 'ลบ',
		'page.alerts.empty.title': 'ยังไม่มีกฎ',
		'page.alerts.empty.body': 'สร้างกฎเพื่อรับการแจ้งเตือนเมื่อราคา ค่า RSI และอื่นๆ เปลี่ยนแปลง',

		// --- หน้า: รายการติดตาม ---
		'page.watchlist.title': 'รายการติดตาม',
		'page.watchlist.subtitle': 'ติดตามหุ้นที่คุณสนใจ — ราคาสด โดยไม่ต้องถือพอร์ต',
		'page.watchlist.searchPlaceholder': 'ค้นหาสัญลักษณ์ที่ต้องการติดตาม (เช่น AAPL, Tesla)…',
		'page.watchlist.empty': 'ยังไม่มีหุ้นในรายการ — ค้นหาด้านบนเพื่อเพิ่ม',

		// --- หน้า: การแจ้งเตือน ---
		'page.notifications.title': 'การแจ้งเตือน',
		'page.notifications.empty': 'ไม่มีการแจ้งเตือนใหม่',
		'page.notifications.markAllRead': 'ทำเครื่องหมายว่าอ่านแล้วทั้งหมด',

		// --- หน้า: ตั้งค่า ---
		'page.settings.title': 'ตั้งค่า',
		'page.settings.subtitle': 'จัดการบัญชีและการตั้งค่าของคุณ',
		'page.settings.language': 'ภาษา',
		'page.settings.language.subtitle': 'เลือกภาษาที่ต้องการใช้สำหรับแดชบอร์ด',
		'page.settings.account': 'บัญชี',
		'page.settings.account.subtitle': 'ออกจากระบบในอุปกรณ์นี้',
		'page.settings.billing': 'การเรียกเก็บเงิน',
		'page.settings.billing.subtitle': 'จัดการการสมัครสมาชิกและวิธีการชำระเงินของคุณ',
		'page.settings.billing.plan': 'แพ็กเกจปัจจุบัน',
		'page.settings.billing.manage': 'จัดการการเรียกเก็บเงิน',
		'page.settings.billing.manage.hint': 'อัปเดตบัตร เปลี่ยนแพ็กเกจ หรือยกเลิกได้ทุกเมื่อ',
		'page.settings.billing.upgrade': 'อัปเกรดเป็น Premium',
		'page.settings.billing.upgraded': 'อัปเดตการสมัครสมาชิกเรียบร้อยแล้ว — ยินดีต้อนรับ!',
		'page.settings.billing.nostripe.title': 'ไม่มีบัญชีเรียกเก็บเงิน',
		'page.settings.billing.nostripe': 'ยังไม่มีบัญชีเรียกเก็บเงิน Stripe สำหรับบัญชีนี้ หากคิดว่านี่เป็นข้อผิดพลาดโปรดติดต่อฝ่ายสนับสนุน หรือสมัครผ่านหน้า Pricing เพื่อสร้างบัญชี',

		// --- การกระทำทั่วไป ---
		'action.cancel': 'ยกเลิก',
		'action.save': 'บันทึก',
		'action.saving': 'กำลังบันทึก…',
		'action.delete': 'ลบ',
		'action.deleteEverything': 'ลบทั้งหมด',
		'action.deleting': 'กำลังลบ…',
		'action.reset': 'RESET',
		'action.read': 'อ่าน',
		'action.dismiss': 'ปิด',
		'action.retry': 'ลองอีกครั้ง',
		'action.close': 'ปิด',
		'action.add': 'เพิ่ม',
		'action.done': 'เสร็จสิ้น',
		'action.create': 'สร้าง',

		// --- แบนเนอร์ ---
		'banner.breaking': 'ด่วน',

		// --- ไดอะล็อกรีเซ็ต ---
		'reset.title': 'รีเซ็ตข้อมูลทั้งหมด',
		'reset.subtitle': 'การกระทำนี้ไม่สามารถย้อนกลับได้',
		'reset.confirm': 'พิมพ์ RESET เพื่อยืนยัน',
		'reset.warning': 'จะลบแบบถาวร',
		'reset.allTrades': 'การซื้อขายที่ปิดแล้วทั้งหมด',
		'reset.allPositions': 'พอร์ตที่เปิดอยู่ทั้งหมด',
		'reset.allEntries': 'รายการยอดเงินทั้งหมด',
		'reset.cashKept': 'ยอดเงินสดจะถูกเก็บไว้',
		'reset.success.title': 'รีเซ็ตข้อมูลเรียบร้อย',
		'reset.success.cashKept': 'ยอดเงินสดถูกเก็บไว้',

		// --- ป้าย KPI ---
		'kpi.totalReturn': 'ผลตอบแทนรวม',
		'kpi.sharpe': 'Sharpe',
		'kpi.winRate': 'อัตราชนะ',
		'kpi.maxDrawdown': 'Drawdown สูงสุด',
		'kpi.cagr': 'CAGR',
		'kpi.profitFactor': 'Profit Factor',
		'kpi.allTime': 'ทั้งหมด'
	}
};
