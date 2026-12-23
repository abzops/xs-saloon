import { useLang, useView, type AppLang } from '../../lib/view';

const en = {
  locale: 'en-IN',
  home: 'Home', bookings: 'Bookings', bills: 'Bills', clients: 'Clients', more: 'More',
  services: 'Services', stock: 'Inventory', reports: 'Reports', settings: 'Settings', signOut: 'Sign out', look: 'Appearance', looks: { system: 'Auto', light: 'Light', dark: 'Dark' },
  roles: { owner: 'Owner', manager: 'Manager', receptionist: 'Receptionist', stylist: 'Stylist' }, trialEnds: (n: number) => `Trial ends in ${n} day${n === 1 ? '' : 's'}`,
  seePlans: 'See plans', askOwner: 'Ask the owner to choose a plan.', suspended: 'This salon is suspended. You can view and export, but changes are paused. Write to support@xelorsoft.com.',
  planOver: (had: boolean) => `Your ${had ? 'plan' : 'free trial'} has ended. You can view and export everything, but changes and online booking are paused.`,
  planGrace: (n: number) => `Your plan has ended. Changes pause in ${n} day${n === 1 ? '' : 's'}.`, trialSoon: (n: number) => `Your free trial ends in ${n} day${n === 1 ? '' : 's'}.`, planSoon: (n: number) => `Your plan ends in ${n} day${n === 1 ? '' : 's'}.`,
  hello: 'What would you like to do?', newBill: 'New bill', newBillSub: 'Client is paying now', book: 'Book a client', bookSub: 'For today or another day',
  todayList: 'Today’s bookings', findClient: 'Find a client', findClientSub: 'Name or phone number', salesToday: 'Sales today', nBills: (n: number) => `${n} bill${n === 1 ? '' : 's'}`,
  nBookings: (n: number) => (n ? `${n} booking${n === 1 ? '' : 's'}` : 'No bookings yet'), comingUp: 'Coming up today', nothing: 'No more bookings today.',
  start: 'Get your salon ready', startServices: 'Check your services and prices', startTeam: 'Add your team', startHours: 'Set your opening hours',
  step: (n: number, of: number) => `Step ${n} of ${of}`, back: 'Back', next: 'Next', change: 'Change',
  whoBill: 'Who is the bill for?', whoBook: 'Who is coming?', search: 'Name or phone number', recent: 'Recent clients', visits: (n: number) => (n ? `${n} visit${n === 1 ? '' : 's'}` : 'New client'),
  noMatch: 'No client found with that.', addClient: 'Add a new client', name: 'Name', phone: 'Phone number', saveClient: 'Save client', noName: 'Skip, bill without a name',
  whatBill: 'What was done?', whatBook: 'What do they want?', all: 'All', minutes: (n: number) => `${n} min`, didBy: 'Who did it?', withWhom: 'Who will do it?', pickPerson: 'Choose the person to go on.', pickService: 'Tap one or more services.',
  pay: 'How did they pay?', total: 'Total', cash: 'Cash', upi: 'UPI (GPay, PhonePe)', card: 'Card', later: 'Will pay later', laterNeeds: 'To pay later, first go back and choose the client.',
  included: 'included', discount: 'Give a discount', discountLine: 'Discount', discountAmount: 'Discount in rupees', saveBill: 'Save bill', options: 'Products, tip or split payment',
  saved: 'Bill saved', savedDue: (a: string) => `${a} still to be paid`, sendBill: 'Print or send the bill', another: 'Make another bill',
  when: 'Which day and time?', today: 'Today', tomorrow: 'Tomorrow', otherDay: 'Another day', noTimes: 'No free time on this day. Choose another day or person.', morning: 'Morning', afternoon: 'Afternoon', evening: 'Evening',
  bookIt: 'Book it', booked: 'Booked', bookedSeeDay: 'See that day', bookAnother: 'Book another client',
  arrived: 'Client arrived', makeBill: 'Make bill', paid: 'Bill made', dayEmpty: 'No bookings on this day.', prevDay: 'Day before', nextDay: 'Day after', leave: 'Staff leave',
  team: 'Team', addStaff: 'Add a staff member', staffName: 'What is their name?', staffPhone: 'What is their WhatsApp number?', staffPhoneWhy: 'You will send their login to this number.', noPhone: 'Skip, no number',
  staffRole: 'What will they do?', roleStylist: 'Stylist', roleStylistSub: 'Takes bookings. Does not see money.', roleReceptionist: 'Receptionist', roleReceptionistSub: 'Takes bookings, makes bills, manages clients.', roleManager: 'Manager', roleManagerSub: 'Everything except settings and team.', roleOwner: 'Owner',
  saveLogin: 'Save and make login', saveNoLogin: 'Save without a login', loginsFull: (n: number) => `Your plan includes ${n} staff logins and all are in use. You can still save this person without a login.`,
  loginReady: 'Login is ready', passwordReady: 'New password is ready', username: 'Username', password: 'Password', messageLang: 'WhatsApp message language', sendLogin: 'Send on WhatsApp', copyLogin: 'Copy the message', copied: 'Copied', copyFailed: 'Could not copy. Write it down instead.',
  noNumber: 'No WhatsApp number is saved for this person. Copy the message or write it down.', onceOnly: 'The password is shown only now. If it is lost, make a new one from Team.', done: 'Done', wait: 'Please wait…',
  hasLogin: 'Has a login', noLogin: 'No login', isOff: 'Turned off', waitingEmail: 'Email invite not used yet', you: 'you', makeLogin: 'Make a login', newPassword: 'Make a new password', ownEmail: 'Signs in with their own email. They can use “Forgot password” on the sign-in page.',
  turnOff: 'Turn off', turnOn: 'Turn on again', turnOffAsk: (n: string) => `Turn off ${n}? They can no longer open the app or take bookings. Old bills and bookings stay.`, yesOff: 'Yes, turn off', no: 'No, go back', staffMore: 'Work days, commission and more', savedNoLogin: (m: string) => `Saved, but the login was not made. ${m.replace(/^The login could not be made\.\s*/, '')}`, problem: (m: string) => m,
  fullView: 'Switch to full view', easyView: 'Switch to easy view',
};
type Words = typeof en;

// What the server can answer, in Malayalam. Anything unknown is shown as it came.
const PROBLEMS_ML: [RegExp, string][] = [
  [/username was just taken/, 'ആ യൂസർനെയിം ഇപ്പോൾ മറ്റൊരാൾക്ക് കിട്ടി. ഒന്നുകൂടി ശ്രമിക്കുക.'],
  [/^No connection/, 'ഇന്റർനെറ്റ് ഇല്ല. കണക്ഷൻ നോക്കി വീണ്ടും ശ്രമിക്കുക.'],
  [/could not be made/, 'ലോഗിൻ ഉണ്ടാക്കാൻ പറ്റിയില്ല. വീണ്ടും ശ്രമിക്കുക.'],
  [/Something went wrong/, 'അത് ചെയ്യാൻ പറ്റിയില്ല. വീണ്ടും ശ്രമിക്കുക.'],
  [/staff logins/, 'പ്ലാനിലെ എല്ലാ സ്റ്റാഫ് ലോഗിനും ഉപയോഗിച്ചു.'],
  [/plan has ended/, 'പ്ലാൻ തീർന്നു, അതുകൊണ്ട് സേവ് ആയില്ല. ഉടമയ്ക്ക് സെറ്റിങ്സിൽ പോയി പുതിയ പ്ലാൻ എടുക്കാം.'],
  [/salon is suspended/, 'സലൂൺ താൽക്കാലികമായി നിർത്തിയിരിക്കുന്നു. support@xelorsoft.com-ലേക്ക് എഴുതുക.'],
  [/^Please sign in/, 'വീണ്ടും ലോഗിൻ ചെയ്യുക.'],
  [/do not have permission|^Not allowed/, 'നിങ്ങൾക്ക് ഇത് ചെയ്യാൻ അനുവാദമില്ല.'],
  [/already has an appointment|already taken by another booking|just taken/, 'ആ സമയത്ത് വേറെ ബുക്കിങ് ഉണ്ട്.'],
  [/on leave at that time/, 'ആ സമയത്ത് ആൾ ലീവാണ്.'],
  [/marked closed/, 'ആ സമയത്ത് സലൂൺ അടവാണ്.'],
  [/time has passed|too soon/, 'ആ സമയം കഴിഞ്ഞു. വേറെ സമയം നോക്കുക.'],
  [/already billed/, 'ഇതിന് ബിൽ ചെയ്തു കഴിഞ്ഞു.'],
  [/can no longer be changed|not open for billing/, 'ഈ ബുക്കിങ് ഇനി മാറ്റാൻ പറ്റില്ല.'],
  [/client with this phone number already exists/, 'ഈ ഫോൺ നമ്പറിൽ ഒരാൾ ഉണ്ട്. പേര് തിരഞ്ഞു നോക്കുക.'],
  [/valid phone number/, 'ഫോൺ നമ്പർ ശരിയല്ല. ഒന്നുകൂടി നോക്കുക.'],
  [/Discount is larger|discount is larger/, 'ഡിസ്കൗണ്ട് ബില്ലിനേക്കാൾ കൂടുതലാണ്.'],
  [/more than the b/, 'ബില്ലിനേക്കാൾ കൂടുതൽ തുകയാണ്.'],
  [/client before leaving a balance/, 'പിന്നെ തരാൻ ആണെങ്കിൽ ആളെ തിരഞ്ഞെടുക്കണം.'],
  [/reason is required/, 'കാരണം എഴുതുക.'],
  [/own leave/, 'നിങ്ങളുടെ സ്വന്തം ലീവ് മാത്രമേ മാറ്റാൻ പറ്റൂ.'],
  [/end must be after the start/, 'തീരുന്ന സമയം തുടങ്ങുന്നതിന് ശേഷം വേണം.'],
  [/up to 120 days/, 'ഒരു തവണ 120 ദിവസം വരെ മാത്രം.'],
  [/owner or manager can (re)?open|owner or manager can close/, 'ഉടമയ്ക്കോ മാനേജർക്കോ മാത്രമേ ഇത് പറ്റൂ.'],
];
const problemMl = (m: string) => PROBLEMS_ML.find(([re]) => re.test(m))?.[1] ?? m;
const ml: Words = {
  locale: 'ml-IN',
  home: 'ഹോം', bookings: 'ബുക്കിങ്', bills: 'ബില്ലുകൾ', clients: 'കസ്റ്റമേഴ്സ്', more: 'കൂടുതൽ',
  services: 'സർവീസുകൾ', stock: 'സ്റ്റോക്ക്', reports: 'റിപ്പോർട്ട്', settings: 'സെറ്റിങ്സ്', signOut: 'സൈൻ ഔട്ട്', look: 'നിറം', looks: { system: 'ഓട്ടോ', light: 'ലൈറ്റ്', dark: 'ഡാർക്ക്' },
  roles: { owner: 'ഉടമ', manager: 'മാനേജർ', receptionist: 'റിസപ്ഷൻ', stylist: 'സ്റ്റൈലിസ്റ്റ്' }, trialEnds: (n) => `ട്രയൽ തീരാൻ ${n} ദിവസം`,
  seePlans: 'പ്ലാനുകൾ കാണുക', askOwner: 'പ്ലാൻ എടുക്കാൻ ഉടമയോട് പറയുക.', suspended: 'ഈ സലൂൺ താൽക്കാലികമായി നിർത്തിയിരിക്കുന്നു. കാണാം, ഡൗൺലോഡ് ചെയ്യാം; മാറ്റം വരുത്താൻ പറ്റില്ല. support@xelorsoft.com-ലേക്ക് എഴുതുക.',
  planOver: (had) => `${had ? 'പ്ലാൻ' : 'ഫ്രീ ട്രയൽ'} തീർന്നു. എല്ലാം കാണാം, ഡൗൺലോഡ് ചെയ്യാം. പക്ഷേ മാറ്റങ്ങളും ഓൺലൈൻ ബുക്കിങ്ങും ഇപ്പോൾ പറ്റില്ല.`,
  planGrace: (n) => `പ്ലാൻ തീർന്നു. ${n} ദിവസം കഴിഞ്ഞാൽ മാറ്റം വരുത്താൻ പറ്റില്ല.`, trialSoon: (n) => `ഫ്രീ ട്രയൽ തീരാൻ ${n} ദിവസം.`, planSoon: (n) => `പ്ലാൻ തീരാൻ ${n} ദിവസം.`,
  hello: 'എന്താണ് ചെയ്യേണ്ടത്?', newBill: 'പുതിയ ബിൽ', newBillSub: 'ഇപ്പോൾ പണം വാങ്ങാൻ', book: 'ബുക്കിങ് എടുക്കാം', bookSub: 'ഇന്നോ മറ്റൊരു ദിവസമോ',
  todayList: 'ഇന്നത്തെ ബുക്കിങ്', findClient: 'കസ്റ്റമറെ കണ്ടെത്താം', findClientSub: 'പേര് അല്ലെങ്കിൽ ഫോൺ നമ്പർ', salesToday: 'ഇന്നത്തെ വിൽപ്പന', nBills: (n) => `${n} ബിൽ`,
  nBookings: (n) => (n ? `${n} ബുക്കിങ്` : 'ബുക്കിങ് ഒന്നുമില്ല'), comingUp: 'ഇന്ന് ഇനി വരാനുള്ളവർ', nothing: 'ഇന്ന് ഇനി ബുക്കിങ് ഇല്ല.',
  start: 'സലൂൺ തയ്യാറാക്കാം', startServices: 'സർവീസും വിലയും നോക്കുക', startTeam: 'സ്റ്റാഫിനെ ചേർക്കുക', startHours: 'തുറക്കുന്ന സമയം ഇടുക',
  step: (n, of) => `ഘട്ടം ${n} / ${of}`, back: 'പിന്നോട്ട്', next: 'അടുത്തത്', change: 'മാറ്റുക',
  whoBill: 'ആർക്കാണ് ബിൽ?', whoBook: 'ആരാണ് വരുന്നത്?', search: 'പേര് / ഫോൺ നമ്പർ', recent: 'അടുത്തിടെ വന്നവർ', visits: (n) => (n ? `${n} തവണ വന്നു` : 'പുതിയ ആൾ'),
  noMatch: 'അങ്ങനെ ആരെയും കണ്ടില്ല.', addClient: 'പുതിയ ആളെ ചേർക്കുക', name: 'പേര്', phone: 'ഫോൺ നമ്പർ', saveClient: 'സേവ് ചെയ്യുക', noName: 'പേരില്ലാതെ ബിൽ ചെയ്യാം',
  whatBill: 'എന്തൊക്കെ ചെയ്തു?', whatBook: 'എന്താണ് ചെയ്യേണ്ടത്?', all: 'എല്ലാം', minutes: (n) => `${n} മിനിറ്റ്`, didBy: 'ആരാണ് ചെയ്തത്?', withWhom: 'ആരാണ് ചെയ്യുക?', pickPerson: 'ആളെ തിരഞ്ഞെടുക്കുക.', pickService: 'സർവീസിൽ തൊടുക. ഒന്നിലധികം ആകാം.',
  pay: 'പണം എങ്ങനെ തന്നു?', total: 'ആകെ', cash: 'ക്യാഷ്', upi: 'UPI (GPay, PhonePe)', card: 'കാർഡ്', later: 'പിന്നെ തരും', laterNeeds: 'പിന്നെ തരാൻ ആണെങ്കിൽ, ആദ്യം പിന്നോട്ട് പോയി ആളെ തിരഞ്ഞെടുക്കുക.',
  included: 'ഉൾപ്പെടെ', discount: 'ഡിസ്കൗണ്ട് കൊടുക്കാം', discountLine: 'ഡിസ്കൗണ്ട്', discountAmount: 'ഡിസ്കൗണ്ട് (രൂപ)', saveBill: 'ബിൽ സേവ് ചെയ്യുക', options: 'പ്രോഡക്ട്, ടിപ്പ്, പല രീതിയിൽ പണം',
  saved: 'ബിൽ സേവ് ആയി', savedDue: (a) => `${a} കിട്ടാനുണ്ട്`, sendBill: 'ബിൽ പ്രിന്റ് ചെയ്യുക / അയയ്ക്കുക', another: 'അടുത്ത ബിൽ',
  when: 'ഏത് ദിവസം, എത്ര മണിക്ക്?', today: 'ഇന്ന്', tomorrow: 'നാളെ', otherDay: 'മറ്റൊരു ദിവസം', noTimes: 'ഈ ദിവസം ഒഴിവില്ല. മറ്റൊരു ദിവസമോ ആളെയോ നോക്കുക.', morning: 'രാവിലെ', afternoon: 'ഉച്ചയ്ക്ക്', evening: 'വൈകുന്നേരം',
  bookIt: 'ബുക്ക് ചെയ്യുക', booked: 'ബുക്ക് ആയി', bookedSeeDay: 'ആ ദിവസം കാണുക', bookAnother: 'അടുത്ത ബുക്കിങ്',
  arrived: 'ആൾ എത്തി', makeBill: 'ബിൽ ചെയ്യുക', paid: 'ബിൽ ചെയ്തു', dayEmpty: 'ഈ ദിവസം ബുക്കിങ് ഇല്ല.', prevDay: 'തലേ ദിവസം', nextDay: 'അടുത്ത ദിവസം', leave: 'സ്റ്റാഫ് ലീവ്',
  team: 'സ്റ്റാഫ്', addStaff: 'പുതിയ സ്റ്റാഫിനെ ചേർക്കുക', staffName: 'പേര് എന്താണ്?', staffPhone: 'വാട്സ്ആപ്പ് നമ്പർ എന്താണ്?', staffPhoneWhy: 'ലോഗിൻ വിവരങ്ങൾ ഈ നമ്പറിലേക്ക് അയയ്ക്കാം.', noPhone: 'നമ്പർ ഇല്ല, അടുത്തത്',
  staffRole: 'എന്താണ് ജോലി?', roleStylist: 'സ്റ്റൈലിസ്റ്റ്', roleStylistSub: 'ബുക്കിങ് എടുക്കാം. പണത്തിന്റെ കണക്ക് കാണില്ല.', roleReceptionist: 'റിസപ്ഷൻ', roleReceptionistSub: 'ബുക്കിങ്, ബിൽ, കസ്റ്റമേഴ്സ്.', roleManager: 'മാനേജർ', roleManagerSub: 'സെറ്റിങ്സും സ്റ്റാഫും ഒഴികെ എല്ലാം.', roleOwner: 'ഉടമ',
  saveLogin: 'സേവ് ചെയ്ത് ലോഗിൻ ഉണ്ടാക്കുക', saveNoLogin: 'ലോഗിൻ ഇല്ലാതെ സേവ് ചെയ്യുക', loginsFull: (n) => `നിങ്ങളുടെ പ്ലാനിൽ ${n} സ്റ്റാഫ് ലോഗിൻ ആണ് ഉള്ളത്. എല്ലാം ഉപയോഗിച്ചു. ലോഗിൻ ഇല്ലാതെ ഈ ആളെ ചേർക്കാം.`,
  loginReady: 'ലോഗിൻ റെഡി', passwordReady: 'പുതിയ പാസ്‌വേഡ് റെഡി', username: 'Username', password: 'Password', messageLang: 'വാട്സ്ആപ്പ് മെസ്സേജിന്റെ ഭാഷ', sendLogin: 'വാട്സ്ആപ്പിൽ അയയ്ക്കുക', copyLogin: 'മെസ്സേജ് കോപ്പി ചെയ്യുക', copied: 'കോപ്പി ആയി', copyFailed: 'കോപ്പി ആയില്ല. എഴുതി വെക്കുക.',
  noNumber: 'ഈ ആളുടെ വാട്സ്ആപ്പ് നമ്പർ ഇല്ല. മെസ്സേജ് കോപ്പി ചെയ്യുക, അല്ലെങ്കിൽ എഴുതി വെക്കുക.', onceOnly: 'പാസ്‌വേഡ് ഇപ്പോൾ മാത്രമേ കാണൂ. മറന്നാൽ സ്റ്റാഫിൽ പോയി പുതിയത് ഉണ്ടാക്കാം.', done: 'കഴിഞ്ഞു', wait: 'കാത്തിരിക്കുക…',
  hasLogin: 'ലോഗിൻ ഉണ്ട്', noLogin: 'ലോഗിൻ ഇല്ല', isOff: 'ഓഫ് ആണ്', waitingEmail: 'ഇമെയിൽ വഴി ഇതുവരെ ചേർന്നിട്ടില്ല', you: 'നിങ്ങൾ', makeLogin: 'ലോഗിൻ ഉണ്ടാക്കുക', newPassword: 'പുതിയ പാസ്‌വേഡ് ഉണ്ടാക്കുക', ownEmail: 'സ്വന്തം ഇമെയിൽ ഉപയോഗിച്ചാണ് ലോഗിൻ. പാസ്‌വേഡ് മറന്നാൽ ലോഗിൻ പേജിലെ “Forgot password” ഉപയോഗിക്കാം.',
  turnOff: 'ഓഫ് ചെയ്യുക', turnOn: 'വീണ്ടും ഓൺ ചെയ്യുക', turnOffAsk: (n) => `${n}-നെ ഓഫ് ചെയ്യണോ? പിന്നെ ആപ്പ് തുറക്കാനോ ബുക്കിങ് എടുക്കാനോ പറ്റില്ല. പഴയ ബില്ലും ബുക്കിങ്ങും അവിടെത്തന്നെ ഉണ്ടാകും.`, yesOff: 'അതെ, ഓഫ് ചെയ്യുക', no: 'വേണ്ട', staffMore: 'ജോലി ദിവസം, കമ്മീഷൻ, മറ്റു കാര്യങ്ങൾ', savedNoLogin: (m) => `സേവ് ആയി, പക്ഷേ ലോഗിൻ ആയില്ല. ${/could not be made/.test(m) ? 'വീണ്ടും ശ്രമിക്കുക.' : problemMl(m)}`, problem: problemMl,
  fullView: 'ഫുൾ വ്യൂ', easyView: 'എളുപ്പമുള്ള വ്യൂ കാണുക',
};

/** Words for the menu and its notices: the chosen language in Easy view, English in Full view (its screens are English). */
export function useMenuWords() {
  const [view] = useView();
  const [lang] = useLang();
  return view === 'easy' && lang === 'ml' ? ml : en;
}
/** The words in the chosen language. Screens that are only in English pass 'en'. */
export function useWords(only?: AppLang) {
  const [lang] = useLang();
  return (only ?? lang) === 'ml' ? ml : en;
}
