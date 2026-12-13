/**
 * Sample data for the static demo build (VITE_DEMO_MODE=true).
 * Everything here is fictional and lives only in the visitor's browser.
 */

export interface Source {
  doc: string;      // document id
  page: number;
  text: string;
}

export interface KnowledgeEntry {
  /** English keywords; a question matches when it contains enough of them */
  keywords: string[];
  /** Keywords in Hindi (Devanagari) / Punjabi (Gurmukhi) that map to this entry */
  localKeywords?: string[];
  /** The English search query shown as "Searched as" for non-English questions */
  canonical: string;
  answer: { en: string; hi?: string; pa?: string };
  sources: Source[];
}

const daysAgo = (n: number, hour = 10) => {
  const d = new Date();
  d.setDate(d.getDate() - n);
  d.setHours(hour, 15 + n, 0, 0);
  return d.toISOString();
};

export const DEMO_USER = {
  id: 'demo-user',
  email: 'demo@antigravity.dev',
  full_name: 'Demo Recruiter',
  role: 'admin',
  is_active: true,
  created_at: daysAgo(30),
};

export const seedUsers = () => [
  DEMO_USER,
  { id: 'u-2', email: 'arjun.mehta@acme-corp.example', full_name: 'Arjun Mehta', role: 'user', is_active: true, created_at: daysAgo(21) },
  { id: 'u-3', email: 'harpreet.kaur@acme-corp.example', full_name: 'Harpreet Kaur', role: 'user', is_active: true, created_at: daysAgo(14) },
  { id: 'u-4', email: 'sara.iyer@acme-corp.example', full_name: 'Sara Iyer', role: 'admin', is_active: true, created_at: daysAgo(9) },
];

export const seedDocuments = () => [
  { id: 'doc-handbook', user_id: DEMO_USER.id, name: 'Employee_Handbook_2026.pdf', file_type: 'pdf', file_hash: 'a1', latest_version: 3, status: 'completed', error_message: null, created_at: daysAgo(12), updated_at: daysAgo(2), sizes: [2.1, 2.3, 2.4], chunks: [212, 226, 231] },
  { id: 'doc-travel', user_id: DEMO_USER.id, name: 'Travel_and_Expense_Policy.pdf', file_type: 'pdf', file_hash: 'b2', latest_version: 1, status: 'completed', error_message: null, created_at: daysAgo(10), updated_at: daysAgo(10), sizes: [0.8], chunks: [64] },
  { id: 'doc-vendor', user_id: DEMO_USER.id, name: 'Vendor_Master_Agreement.docx', file_type: 'docx', file_hash: 'c3', latest_version: 2, status: 'completed', error_message: null, created_at: daysAgo(8), updated_at: daysAgo(3), sizes: [0.4, 0.5], chunks: [41, 47] },
  { id: 'doc-security', user_id: DEMO_USER.id, name: 'IT_Security_Guidelines.pdf', file_type: 'pdf', file_hash: 'd4', latest_version: 1, status: 'completed', error_message: null, created_at: daysAgo(6), updated_at: daysAgo(6), sizes: [1.2], chunks: [88] },
  { id: 'doc-scan', user_id: DEMO_USER.id, name: 'scanned_invoice_0457.pdf', file_type: 'pdf', file_hash: 'e5', latest_version: 1, status: 'failed', error_message: 'Document contains no readable text content.', created_at: daysAgo(1), updated_at: daysAgo(1), sizes: [3.6], chunks: [0] },
];

export const KNOWLEDGE: KnowledgeEntry[] = [
  {
    keywords: ['paid leave', 'leave', 'vacation', 'holiday', 'days off', 'pto', 'annual'],
    localKeywords: ['छुट्टी', 'अवकाश', 'ਛੁੱਟੀ', 'ਛੁੱਟੀਆਂ'],
    canonical: 'How many days of paid leave do employees get?',
    answer: {
      en: 'New employees receive 18 days of paid leave per year, accrued monthly (1.5 days per month of service). Leave requests longer than 5 consecutive working days need manager approval at least two weeks in advance.',
      hi: 'नए कर्मचारियों को हर साल 18 दिनों की सवेतन छुट्टी मिलती है, जो हर महीने 1.5 दिन के हिसाब से जुड़ती है। लगातार 5 कार्यदिवसों से अधिक की छुट्टी के लिए कम से कम दो सप्ताह पहले मैनेजर की मंज़ूरी ज़रूरी है।',
      pa: 'ਨਵੇਂ ਕਰਮਚਾਰੀਆਂ ਨੂੰ ਹਰ ਸਾਲ 18 ਦਿਨਾਂ ਦੀ ਤਨਖਾਹ ਸਮੇਤ ਛੁੱਟੀ ਮਿਲਦੀ ਹੈ, ਜੋ ਹਰ ਮਹੀਨੇ 1.5 ਦਿਨ ਦੇ ਹਿਸਾਬ ਨਾਲ ਜੁੜਦੀ ਹੈ। 5 ਤੋਂ ਵੱਧ ਲਗਾਤਾਰ ਕੰਮ ਦੇ ਦਿਨਾਂ ਦੀ ਛੁੱਟੀ ਲਈ ਦੋ ਹਫ਼ਤੇ ਪਹਿਲਾਂ ਮੈਨੇਜਰ ਦੀ ਮਨਜ਼ੂਰੀ ਲੋੜੀਂਦੀ ਹੈ।',
    },
    sources: [
      { doc: 'doc-handbook', page: 4, text: 'All full-time employees are entitled to eighteen (18) days of paid leave per calendar year, accrued at 1.5 days per month of service.' },
      { doc: 'doc-handbook', page: 5, text: 'Requests for more than five (5) consecutive working days must be submitted to the reporting manager at least two weeks in advance.' },
    ],
  },
  {
    keywords: ['carry', 'carried', 'carry over', 'carry forward', 'unused', 'next year', 'roll over', 'encash'],
    localKeywords: ['अगले साल', 'बची', 'अप्रयुक्त', 'ਅਗਲੇ ਸਾਲ'],
    canonical: 'Can unused leave be carried over to the next year?',
    answer: {
      en: 'Yes. Up to 10 days of unused leave can be carried over into the next calendar year. Anything above 10 days lapses on 31 December and cannot be encashed, except on resignation, when up to 15 days are paid out.',
      hi: 'हाँ, आप अधिकतम 10 दिनों की अप्रयुक्त छुट्टी अगले कैलेंडर वर्ष में ले जा सकते हैं। 10 दिनों से अधिक छुट्टी 31 दिसंबर को समाप्त हो जाती है।',
      pa: 'ਹਾਂ, ਤੁਸੀਂ ਵੱਧ ਤੋਂ ਵੱਧ 10 ਦਿਨਾਂ ਦੀ ਨਾ-ਵਰਤੀ ਛੁੱਟੀ ਅਗਲੇ ਕੈਲੰਡਰ ਸਾਲ ਵਿੱਚ ਲੈ ਜਾ ਸਕਦੇ ਹੋ। 10 ਦਿਨਾਂ ਤੋਂ ਵੱਧ ਛੁੱਟੀ 31 ਦਸੰਬਰ ਨੂੰ ਖ਼ਤਮ ਹੋ ਜਾਂਦੀ ਹੈ।',
    },
    sources: [
      { doc: 'doc-handbook', page: 7, text: 'Up to ten (10) days of unused leave may be carried forward to the following calendar year. Balances above this limit lapse on 31 December.' },
      { doc: 'doc-handbook', page: 8, text: 'Leave encashment is permitted only upon resignation, capped at fifteen (15) days.' },
    ],
  },
  {
    keywords: ['remote', 'work from home', 'wfh', 'hybrid', 'office days', 'from home'],
    localKeywords: ['घर से काम', 'वर्क फ्रॉम होम', 'ਘਰੋਂ ਕੰਮ', 'ਘਰ ਤੋਂ ਕੰਮ'],
    canonical: 'What is the remote work policy?',
    answer: {
      en: 'The company follows a hybrid model: employees work from the office at least 3 days a week (Tuesday to Thursday are core days). Fully remote arrangements need written approval from the department head and HR, and are reviewed every 6 months.',
      hi: 'कंपनी हाइब्रिड मॉडल अपनाती है: कर्मचारियों को हफ़्ते में कम से कम 3 दिन (मंगलवार से गुरुवार) ऑफ़िस से काम करना होता है। पूरी तरह घर से काम के लिए विभाग प्रमुख और HR की लिखित मंज़ूरी चाहिए।',
      pa: 'ਕੰਪਨੀ ਹਾਈਬ੍ਰਿਡ ਮਾਡਲ ਅਪਣਾਉਂਦੀ ਹੈ: ਕਰਮਚਾਰੀਆਂ ਨੂੰ ਹਫ਼ਤੇ ਵਿੱਚ ਘੱਟੋ-ਘੱਟ 3 ਦਿਨ (ਮੰਗਲਵਾਰ ਤੋਂ ਵੀਰਵਾਰ) ਦਫ਼ਤਰ ਤੋਂ ਕੰਮ ਕਰਨਾ ਪੈਂਦਾ ਹੈ। ਪੂਰੀ ਤਰ੍ਹਾਂ ਘਰੋਂ ਕੰਮ ਲਈ ਵਿਭਾਗ ਮੁਖੀ ਅਤੇ HR ਦੀ ਲਿਖਤੀ ਮਨਜ਼ੂਰੀ ਚਾਹੀਦੀ ਹੈ।',
    },
    sources: [
      { doc: 'doc-handbook', page: 12, text: 'Employees are expected to work from the office a minimum of three (3) days per week. Tuesday, Wednesday and Thursday are designated core collaboration days.' },
      { doc: 'doc-handbook', page: 13, text: 'Fully remote arrangements require written approval from the department head and HR and are reviewed every six (6) months.' },
    ],
  },
  {
    keywords: ['parental', 'maternity', 'paternity', 'baby', 'adoption'],
    canonical: 'What parental leave is available?',
    answer: {
      en: 'Birth mothers get 26 weeks of fully paid maternity leave. Fathers and partners get 4 weeks of paid paternity leave, to be taken within 6 months of the birth. Adoptive parents get 12 weeks for a child under 3 months old.',
    },
    sources: [
      { doc: 'doc-handbook', page: 9, text: 'Eligible employees are entitled to twenty-six (26) weeks of fully paid maternity leave.' },
      { doc: 'doc-handbook', page: 10, text: 'Paternity leave of four (4) weeks is available and must be availed within six (6) months of the date of birth or adoption.' },
    ],
  },
  {
    keywords: ['daily allowance', 'per diem', 'allowance', 'meals', 'hotel', 'accommodation', 'domestic travel', 'travel'],
    localKeywords: ['यात्रा', 'भत्ता', 'ਯਾਤਰਾ', 'ਸਫ਼ਰ', 'ਭੱਤਾ'],
    canonical: 'What is the daily allowance for business travel?',
    answer: {
      en: 'For domestic business travel the daily allowance is ₹3,500 in metro cities and ₹2,500 elsewhere, covering meals and local transport. Hotels are booked through the travel desk with a cap of ₹7,000 per night in metros. International per diems follow the country table in Annex B.',
      hi: 'घरेलू व्यावसायिक यात्रा पर दैनिक भत्ता मेट्रो शहरों में ₹3,500 और अन्य जगहों पर ₹2,500 है, जिसमें भोजन और स्थानीय परिवहन शामिल है। होटल ट्रैवल डेस्क से बुक होते हैं, मेट्रो में अधिकतम ₹7,000 प्रति रात।',
      pa: 'ਘਰੇਲੂ ਕਾਰੋਬਾਰੀ ਯਾਤਰਾ ਲਈ ਰੋਜ਼ਾਨਾ ਭੱਤਾ ਮੈਟਰੋ ਸ਼ਹਿਰਾਂ ਵਿੱਚ ₹3,500 ਅਤੇ ਹੋਰ ਥਾਵਾਂ ’ਤੇ ₹2,500 ਹੈ, ਜਿਸ ਵਿੱਚ ਖਾਣਾ ਅਤੇ ਸਥਾਨਕ ਆਵਾਜਾਈ ਸ਼ਾਮਲ ਹੈ।',
    },
    sources: [
      { doc: 'doc-travel', page: 3, text: 'Daily allowance (domestic): ₹3,500 per day in Tier-1/metro cities; ₹2,500 per day in all other locations. The allowance covers meals and local conveyance.' },
      { doc: 'doc-travel', page: 4, text: 'Hotel accommodation must be booked via the corporate travel desk. Nightly caps: ₹7,000 (metro), ₹4,500 (non-metro).' },
    ],
  },
  {
    keywords: ['flight', 'business class', 'economy', 'airfare', 'fly'],
    canonical: 'Which flight class can employees book?',
    answer: {
      en: 'Economy class is the default for all flights. Business class is allowed only for international flights longer than 6 hours, for employees at Director level and above, with prior approval from the CFO.',
    },
    sources: [
      { doc: 'doc-travel', page: 5, text: 'All air travel shall be in economy class. Business class may be approved for international sectors exceeding six (6) hours for Director grade and above, subject to CFO approval.' },
    ],
  },
  {
    keywords: ['reimburse', 'reimbursement', 'expense claim', 'claim', 'receipts', 'submit expenses', 'deadline'],
    canonical: 'What is the deadline for submitting expense claims?',
    answer: {
      en: 'Expense claims must be submitted in the expense portal within 30 days of the trip ending, with itemised receipts for anything over ₹500. Claims are reimbursed in the next payroll cycle after manager approval. Late claims need a written justification and may be rejected.',
    },
    sources: [
      { doc: 'doc-travel', page: 8, text: 'Claims must be filed within thirty (30) days of the completion of travel. Original itemised receipts are mandatory for any expense above ₹500.' },
      { doc: 'doc-travel', page: 9, text: 'Approved claims are reimbursed with the next payroll cycle.' },
    ],
  },
  {
    keywords: ['payment terms', 'pay vendors', 'invoice', 'net', 'vendor payment', 'payment'],
    canonical: 'What are the payment terms for vendors?',
    answer: {
      en: 'Vendors are paid within 45 days of receiving a valid invoice (net 45). Disputed amounts must be raised in writing within 10 business days; the undisputed portion is still paid on time. Late payments accrue interest at 1% per month.',
    },
    sources: [
      { doc: 'doc-vendor', page: 6, text: 'The Company shall pay each undisputed invoice within forty-five (45) days of receipt.' },
      { doc: 'doc-vendor', page: 7, text: 'Any disputed amount shall be notified in writing within ten (10) business days. Overdue amounts bear interest at one percent (1%) per month.' },
    ],
  },
  {
    keywords: ['terminate', 'termination', 'notice period', 'cancel the contract', 'end the agreement'],
    canonical: 'How can the vendor agreement be terminated?',
    answer: {
      en: 'Either party can terminate the agreement for convenience with 60 days of written notice. For a material breach, the other party can terminate with 15 days of notice if the breach is not fixed within that period.',
    },
    sources: [
      { doc: 'doc-vendor', page: 11, text: 'Either Party may terminate this Agreement for convenience upon sixty (60) days’ prior written notice.' },
      { doc: 'doc-vendor', page: 12, text: 'In the event of a material breach not cured within fifteen (15) days of notice, the non-breaching Party may terminate with immediate effect.' },
    ],
  },
  {
    keywords: ['password', 'mfa', '2fa', 'two-factor', 'security', 'login', 'phishing'],
    canonical: 'What are the password and MFA requirements?',
    answer: {
      en: 'Passwords must be at least 14 characters and are not force-rotated unless a compromise is suspected. Multi-factor authentication is mandatory for email, VPN and all admin tools, using the authenticator app (SMS codes are not allowed). Suspected phishing must be reported with the "Report" button within 1 hour.',
    },
    sources: [
      { doc: 'doc-security', page: 2, text: 'Passwords shall be a minimum of fourteen (14) characters. Periodic rotation is not required unless compromise is suspected.' },
      { doc: 'doc-security', page: 3, text: 'MFA via the approved authenticator application is mandatory for e-mail, VPN and privileged systems. SMS-based codes are not permitted.' },
    ],
  },
];

export const SUGGESTED_QUESTIONS = [
  'How many days of paid leave do new employees get?',
  'What is the daily allowance for business travel?',
  'क्या छुट्टी अगले साल में ले जा सकते हैं?',
  'What are the payment terms for vendors?',
  'ਘਰੋਂ ਕੰਮ ਕਰਨ ਦੀ ਨੀਤੀ ਕੀ ਹੈ?',
  'What are the password and MFA requirements?',
];
