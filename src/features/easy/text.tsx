// Words for the popups and the bill page. They are shared by both views: Easy view shows the chosen
// language, Full view stays in English. {0} is filled in by the caller.
import { useMenuWords } from './words';

const T = {
  appointment: ['Appointment', 'ബുക്കിങ്'], newClient: ['New client', 'പുതിയ ആൾ'], call: ['Call', 'വിളിക്കുക'], when: ['When', 'എപ്പോൾ'], with: ['With', 'ചെയ്യുന്നത്'], min: ['{0} min', '{0} മിനിറ്റ്'],
  estimated: ['Estimated total', 'ഏകദേശം ആകെ'], bookingNote: ['Booking note:', 'ബുക്കിങ് കുറിപ്പ്:'], clientNote: ['Client note:', 'ആളെ കുറിച്ച്:'], reasonIs: ['Reason: {0}', 'കാരണം: {0}'],
  confirm: ['Confirm', 'വരുമെന്ന് ഉറപ്പിച്ചു'], markArrived: ['Mark arrived', 'ആൾ എത്തി'], startService: ['Start service', 'പണി തുടങ്ങി'], reschedule: ['Reschedule', 'സമയം മാറ്റുക'], reminder: ['Reminder', 'ഓർമിപ്പിക്കുക'],
  checkout: ['Checkout', 'ബിൽ ചെയ്യുക'], viewBill: ['View bill', 'ബിൽ കാണുക'], noShow: ['Mark no-show', 'ആൾ വന്നില്ല'], noShowTitle: ['Mark as no-show', 'ആൾ വന്നില്ല'], cancel: ['Cancel appointment', 'ബുക്കിങ് ക്യാൻസൽ ചെയ്യുക'],
  cancelWarn: ['The slot opens up for other bookings.', 'ഈ സമയത്ത് വേറെ ആളെ ബുക്ക് ചെയ്യാൻ പറ്റും.'], noShowWarn: ['The client did not come. This is kept on their history.', 'ആൾ വന്നില്ല എന്ന് എഴുതി വെക്കും.'], updated: ['Updated', 'മാറ്റി'],
  editAppt: ['Edit appointment', 'ബുക്കിങ് മാറ്റുക'], newAppt: ['New appointment', 'പുതിയ ബുക്കിങ്'], client: ['Client', 'ആർക്ക്'], services: ['Services', 'സർവീസുകൾ'], stylist: ['Stylist', 'ആര് ചെയ്യും'], date: ['Date', 'ദിവസം'], time: ['Time', 'സമയം'],
  bookedVia: ['Booked via', 'എങ്ങനെ ബുക്ക് ചെയ്തു'], notes: ['Notes (optional)', 'കുറിപ്പ് (വേണമെങ്കിൽ)'], notesHint: ['Preferences, allergies, colour formula…', 'ഇഷ്ടങ്ങൾ, അലർജി…'], pickAnother: ['{0}. Pick another time or stylist, or book it anyway if you\'re sure.', '{0} വേറെ സമയമോ ആളെയോ നോക്കുക. ഉറപ്പാണെങ്കിൽ ഇതുതന്നെ ബുക്ക് ചെയ്യാം.'],
  saveChanges: ['Save changes', 'സേവ് ചെയ്യുക'], bookAppt: ['Book appointment', 'ബുക്ക് ചെയ്യുക'], bookAnyway: ['Book anyway', 'ഉറപ്പാണ്, ബുക്ക് ചെയ്യുക'], apptUpdated: ['Appointment updated', 'ബുക്കിങ് മാറ്റി'], apptBooked: ['Appointment booked', 'ബുക്ക് ആയി'],
  leaveTitle: ['Leave and holidays', 'ലീവും അവധിയും'], who: ['Who', 'ആർക്ക്'], wholeSalon: ['Whole salon (closed)', 'സലൂൺ മുഴുവൻ (അടവ്)'], length: ['Length', 'എത്ര നേരം'], fullDays: ['Full days', 'മുഴുവൻ ദിവസം'], someHours: ['Some hours', 'മണിക്കൂർ'],
  from: ['From', 'എന്നു മുതൽ'], to: ['To', 'എന്നു വരെ'], starts: ['Starts', 'തുടങ്ങുന്നത്'], ends: ['Ends', 'തീരുന്നത്'], reasonOptional: ['Reason (optional)', 'കാരണം (വേണമെങ്കിൽ)'], reasonRequired: ['Reason (required)', 'കാരണം (എഴുതണം)'], addLeave: ['Add leave', 'ലീവ് ചേർക്കുക'],
  leaveAdded: ['Leave added', 'ലീവ് ചേർത്തു'], leaveRemoved: ['Leave removed', 'ലീവ് ഒഴിവാക്കി'], removeLeave: ['Remove this leave?', 'ഈ ലീവ് ഒഴിവാക്കണോ?'], keepIt: ['No, keep it', 'വേണ്ട'], closedDay: ['Salon closed', 'സലൂൺ അടവാണ്'], remove: ['Remove', 'ഒഴിവാക്കുക'],
  clash1: ['Leave added. {0} existing booking in this time still needs moving.', 'ലീവ് ചേർത്തു. ഈ സമയത്തുള്ള {0} ബുക്കിങ് മാറ്റണം.'], clashes: ['Leave added. {0} existing bookings in this time still need moving.', 'ലീവ് ചേർത്തു. ഈ സമയത്തുള്ള {0} ബുക്കിങ്ങുകൾ മാറ്റണം.'],
  change: ['Change', 'മാറ്റുക'], fullName: ['Full name', 'പേര്'], phone: ['Phone', 'ഫോൺ നമ്പർ'], addClient: ['Add client', 'ചേർക്കുക'], cancelAdd: ['Cancel', 'വേണ്ട'], searchClient: ['Search name or phone', 'പേര് / ഫോൺ'], searchClients: ['Search clients', 'ആളെ തിരയുക'],
  addNewClient: ['Add new client', 'പുതിയ ആളെ ചേർക്കുക'], searchServices: ['Search services', 'തിരയുക'], otherCat: ['Other', 'മറ്റുള്ളവ'], noServices: ['No services found.', 'അങ്ങനെ ഒരു സർവീസ് ഇല്ല.'],
  messageTo: ['Message {0}', '{0}: മെസ്സേജ്'], language: ['Language', 'ഭാഷ'], message: ['Message', 'മെസ്സേജ്'], opensWa: ['Opens WhatsApp with this message to {0}. You press send there.', '{0} എന്ന നമ്പറിലേക്ക് ഈ മെസ്സേജുമായി വാട്സ്ആപ്പ് തുറക്കും. അവിടെ അയയ്ക്കുക.'], openWa: ['Open WhatsApp', 'വാട്സ്ആപ്പ് തുറക്കുക'],
  scan: ['Scan with any UPI app. Check the money has arrived, then save.', 'ഏത് UPI ആപ്പിലും സ്കാൻ ചെയ്യാം. പണം വന്നോ എന്ന് നോക്കിയിട്ട് സേവ് ചെയ്യുക.'], upiCode: ['UPI code to pay {0}', '{0} അടയ്ക്കാനുള്ള UPI കോഡ്'],
  billNotFound: ['Bill not found', 'ഈ ബിൽ കണ്ടില്ല'], backToSales: ['Sales', 'ബില്ലുകൾ'], billSaved: ['Bill saved.', 'ബിൽ സേവ് ആയി.'], taxInvoice: ['Tax invoice', 'ടാക്സ് ബിൽ'], bill: ['Bill', 'ബിൽ'], billedTo: ['Billed to', 'ആർക്ക്:'], walkIn: ['Walk-in customer', 'പേരില്ലാത്ത ബിൽ'],
  subtotal: ['Subtotal', 'തുക'], discount: ['Discount', 'ഡിസ്കൗണ്ട്'], taxable: ['Taxable value', 'ടാക്സിന് മുമ്പ്'], taxableAt: ['Taxable value at {0}%', 'ടാക്സിന് മുമ്പ് ({0}%)'], tip: ['Tip', 'ടിപ്പ്'], total: ['Total', 'ആകെ'], due: ['Balance due', 'ഇനി തരാനുള്ളത്'], note: ['Note: {0}', 'കുറിപ്പ്: {0}'],
  voided: ['Voided — {0}', 'റദ്ദാക്കി: {0}'], thanks: ['Thank you! · XS Salon by Xelorsoft', 'നന്ദി! · XS Salon by Xelorsoft'], collect: ['Collect {0}', '{0} വാങ്ങുക'], sendWa: ['Send on WhatsApp', 'വാട്സ്ആപ്പിൽ അയയ്ക്കുക'], print: ['Print', 'പ്രിന്റ്'], share: ['Share', 'ഷെയർ'],
  profile: ['Client profile', 'ആളുടെ വിവരങ്ങൾ'], newBill: ['New bill', 'പുതിയ ബിൽ'], voidBill: ['Void bill', 'ബിൽ റദ്ദാക്കുക'], billVoided: ['Bill voided', 'ബിൽ റദ്ദാക്കി'], copied: ['Bill copied', 'ബിൽ കോപ്പി ആയി'],
  voidWarn: ['Voiding cancels this bill: payments are reversed, sold products go back to stock and the client\'s visit is removed.', 'ഈ ബിൽ റദ്ദാകും: പണം കിട്ടിയ കണക്ക് മാറും, വിറ്റ സാധനം സ്റ്റോക്കിൽ തിരിച്ചു വരും, ആൾ വന്ന കണക്കും പോകും.'],
  collectTitle: ['Collect payment', 'പണം വാങ്ങുക'], method: ['Method', 'എങ്ങനെ തന്നു'], amount: ['Amount (₹)', 'തുക (₹)'], badAmount: ['Enter a valid amount', 'ശരിയായ തുക എഴുതുക'], record: ['Record payment', 'സേവ് ചെയ്യുക'], recorded: ['Payment recorded', 'പണം കിട്ടിയത് ചേർത്തു'],
  // how a booking stands
  s_booked: ['Booked', 'വരാനുണ്ട്'], s_confirmed: ['Confirmed', 'ഉറപ്പിച്ചു'], s_arrived: ['Arrived', 'എത്തി'], s_in_service: ['In service', 'ചെയ്യുന്നു'], s_completed: ['Completed', 'കഴിഞ്ഞു'], s_cancelled: ['Cancelled', 'ക്യാൻസൽ ആയി'], s_no_show: ['No-show', 'വന്നില്ല'],
  s_paid: ['Paid', 'പണം കിട്ടി'], s_partial: ['Part paid', 'കുറച്ച് കിട്ടി'], s_unpaid: ['Unpaid', 'പണം കിട്ടാനുണ്ട്'], s_void: ['Void', 'റദ്ദാക്കി'],
  m_cash: ['Cash', 'ക്യാഷ്'], m_upi: ['UPI', 'UPI'], m_card: ['Card', 'കാർഡ്'], m_bank: ['Bank', 'ബാങ്ക്'], m_other: ['Other', 'മറ്റുള്ളവ'],
  via_walk_in: ['Walk-in', 'നേരിട്ട്'], via_phone: ['Phone', 'ഫോൺ'], via_online: ['Online', 'ഓൺലൈൻ'], via_whatsapp: ['WhatsApp', 'വാട്സ്ആപ്പ്'], via_instagram: ['Instagram', 'ഇൻസ്റ്റഗ്രാം'], via_referral: ['Referral', 'പറഞ്ഞറിഞ്ഞ്'], via_other: ['Other', 'മറ്റുള്ളവ'],
} satisfies Record<string, [string, string]>;
export type TextKey = keyof typeof T;

const fill = (s: string, v: (string | number)[]) => v.reduce<string>((a, x, i) => a.replace(`{${i}}`, String(x)), s);

export function useText() {
  const w = useMenuWords();
  const i = w.locale === 'ml-IN' ? 1 : 0;
  const t = (k: TextKey, ...v: (string | number)[]) => fill(T[k][i], v);
  /** For words that come from the database, such as a status; unknown ones are shown as they are. */
  const of = (group: 's' | 'm' | 'via', value: string) => (T as Record<string, [string, string]>)[`${group}_${value}`]?.[i] ?? value;
  /** On a printed bill the words stay in English: it is the client's copy. */
  const both = (k: TextKey, ...v: (string | number)[]) => (i ? <><span className="screen-only">{t(k, ...v)}</span><span className="print-only" lang="en">{fill(T[k][0], v)}</span></> : t(k, ...v));
  return { w, t, of, both };
}
