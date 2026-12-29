// The words by which a form field says what it asks for (cro module, rule set 0.3.11), in eight languages, and the patterns
// made of them. field-purpose.js decides with them. Pure.
//
// The words are English, Turkish, German, Spanish, French, Italian, Portuguese and Dutch, as `spaced` in field-purpose.js
// writes them: small letters without accents, one space between two words and at both ends of a text.

/** How a control takes an answer about the visitor. @typedef {'text'|'lines'|'number'|'list'} Entry */

const EMAIL = 'e ?mail|e ?mailadres(?:se)?|mailadres(?:se)?|emailaddress|mail|e ?posta|correo|courriel|epost';
const PHONE = 'phone|phonenumber|telephone|tel|telefon(?:u|nummer)?|telefon[oe]|telefoon(?:nummer)?|cellphone|ceptel(?:efonu?)?|gsm|handy(?:nummer)?|mobilnummer|celular|cellulare|telemovel';
/** A mobile phone, no "mobile app". The word also names the narrow layout of a page or a cell of a table: `LAYOUT_WORDS`. */
const MOBILE = '(?<! app )(?:mobile(?! app )|mobil|mobiel|movil|cell|portable)';
const NAME = 'name|fullname|firstname|lastname|fname|lname|surname|givenname|familyname|vorname|nachname|nombre|apellidos?|prenom|nom|nome|cognome|sobrenome|adsoyad|soyad|soyadi|isim|voornaam|achternaam|naam';
const ADDRESS = 'address[123]?|addr|street|adres|adresi|adresse|direccion|endereco|indirizzo|strasse';
const NUMBER = 'number|nummer|numero|numara[a-z]*';
// With the endings that words have in a label: "Frequency of our emails", "Modell Ihres Handys", "Telefonunuzun modeli".
const ANY_EMAIL = `${EMAIL}|(?:e ?)?mails|e ?posta[a-z]*|correos|courriels`;
const ANY_PHONE = `${PHONE}|${MOBILE}|handys|smartphones?|iphone|telefon[a-z]*`;
const ANY_ADDRESS = `${ADDRESS}|adress|adres[a-z]*`;

/** Finds one of the words in a text. @param {string} words */
const has = (words) => new RegExp(` (?:${words}) `);
export const NAMES_PHONE = has(ANY_PHONE);

/** Words for a part of a phone number and nothing else. */
const PART_ONLY = 'extension|dahili|[a-z]*vorwahl|durchwahl|prefijo|indicatif|prefisso|ddi|ddd|land(?:en)?code';
/** What a form asks for apart from the rest of a phone number: the code of the country or the area, or the extension. */
const PART = `(?:country|area) code|codigo|codice|${PART_ONLY}`;
/** Before such a part, "with" or "without": a phone number with its country code, or without it, is a whole one. */
const WITH = 'with(?:out)?|includ(?:e|ing)|incl(?:usief)?|mit|inkl(?:usive)?|ohne|avec|sans|con|senza|sin|com|sem|met|zonder|ile';
/** Such a part beside the phone. Some words say so only after it: `country_phone` is a whole number. */
const PHONE_PART = new RegExp(` (?:${ANY_PHONE}) (?:(?!(?:${WITH}) )\\S+ )*(?:${PART}|countr(?:y|ies)|area|code|prefix|ext|ulke|alan|kodu?) | (?:${PART}) (?:.* )?(?:${ANY_PHONE}) `);
/** A label that begins with such a part, or with one word before it: "Country code", "Your area code", but not "With country code", "Alan kodu ile" or "Country code included". */
export const PART_FIRST = new RegExp(`^ (?:(?!(?:${WITH}) )\\S+ )?(?:${PART}|ext|(?:ulke|alan) kodu) (?!(?:.* )?(?:ile|olmadan|dahil|included|incluid[oa]|incluso?|inklusive|inbegrepen) )`);
/** What says that such a label asks for more than the part: "Area code and number", "DDD - Telefone", "WhatsApp DDD". */
export const NAMES_NUMBER = has(`${ANY_PHONE}|[a-z]*(?:${NUMBER})|whats ?app`);
/** A label that asks for the whole number, whatever the name says: "Telefone com DDD", "DDD + Telefone". */
export const WHOLE_NUMBER = has(`(?:${ANY_PHONE}|[a-z]*(?:${NUMBER})) (?:${WITH})|(?:and|ve|und|y|et|e|en) (?:${ANY_PHONE}|[a-z]*(?:${NUMBER}))`);
/** A word for the narrow layout in a name or an id, unless the next one says that it is a phone: its number, a part of it or "with". */
export const LAYOUT_WORDS = new RegExp(` (?:${MOBILE})(?= (?!(?:${NUMBER}|no|nr|${PART}|code|prefix|ext|${WITH}) ))`, 'g');
/** The part of a name that a list can offer: "Dr", "Ms", "Jr". */
const NAME_TITLE = new RegExp(`^(?=.* (?:${NAME}) ).* (?:title|prefix|suffix|salutation) `);
/** A postal address: the one of an email (`email_address`, `adresse_email`) is none. */
const POSTAL_ADDRESS = new RegExp(`^(?!.* (?:${EMAIL}) ).* (?:${ADDRESS}) `);
/** On several lines, `mail_address` is a postal address too: an email address takes one. */
const MAIL_ADDRESS = /(?<! e) mail address /;

/**
 * The kinds of information about the visitor, the words for them and how a control can take each: nobody picks their
 * email address, phone number or name from a list, a number field takes digits, and only an address has several lines
 * (HTML names no other detail of a person in its control group Multiline). The first that fits a control counts.
 * @type {readonly (readonly [kind: string, words: RegExp, entries: readonly Entry[]])[]}
 */
export const KINDS = [
  ['email', has(EMAIL), ['text']],
  ['phone_part', PHONE_PART, ['text', 'number', 'list']],
  ['phone', has(`${PHONE}|${MOBILE}`), ['text', 'number']],
  ['name', NAME_TITLE, ['list']],
  ['name', has(NAME), ['text']],
  ['address', POSTAL_ADDRESS, ['text', 'lines', 'list']],
  ['address', MAIL_ADDRESS, ['lines']],
  ['postal_code', has('zip|zipcode|postcode|postal|postalcode|plz|postleitzahl|codigopostal|codepostal|posta ?kodu'), ['text', 'number', 'list']],
  ['city', has('city|town|sehir|ilce|ciudad|ville|stadt|citta|cidade|plaats'), ['text', 'list']],
  ['country', has('country|ulke|pais|pays|paese'), ['text', 'list']],
  ['card_number', has('card ?number|cc ?number|credit ?card|kart ?no|kart ?numarasi'), ['text', 'number', 'list']],
  ['username', has('username|kullanici ?adi'), ['text']],
];

/** Words that make a field something other than the visitor's own details ("domain name", "file name", "product name"). */
export const NOT_PERSONAL = has('domain|file|filename|product|search|coupon|promo|voucher|gift|discount|captcha|subject|message|comments?');

/** Between the word for a phone or an email and what is asked about it: `phone_number_type`, `email_newsletter_format`, "Telefonunuz hangi model?". */
const BETWEEN = `${NUMBER}|no|nr|address|adres(?:se|i)?|call|gorusme|newsletter|bulten|notification|hangi|s|[0-9]+`;
/** "of" or "is", with one more word or none: `type_of_phone`, "Marque de votre téléphone", "Defekt am Handy", "What brand is your phone?". */
const OF = '(?:of|is|de|del|dell[ae]?|di|do|du|des|d|es|est|van|von|vom|der|am|ist|ihres|deines|ihrer|deiner)(?: [a-z]+)?';

/**
 * The patterns for the first place where a text names a phone, an email or an address, and for the words around it that
 * ask for something about it. In English, Turkish, German and Dutch that word comes last (`phone_model`,
 * `telefon_modeli`, "Handymodell"); before the phone it says whose number it is (`ContactModel.Phone`). In Spanish,
 * French, Italian and Portuguese, and for some Dutch words, it comes first, and in a name on either side
 * (`modelo_telefono`, `telefono_modelo`). The words of all languages are looked for together, so one that two of them
 * share counts where either puts it: `color_phone` is a colour. One that means something else in another language counts
 * only where it cannot be that word: "size" is Turkish for "to you", "os" Spanish for "you", "staat" Dutch for "is",
 * "Kind" German for "child".
 * @param {string} named     Words for the phone, the email or the address.
 * @param {string[]} last    What is asked about it, after it or before "of".
 * @param {string[]} either  What is asked about it, after it, before it or before "of".
 */
function about(named, last, either) {
  const mention = ` (?:${named})(?: (?:${named}|${BETWEEN}))*`;
  const asked = [...last, ...either].join('|');
  return {
    mention: new RegExp(`${mention}(?= |(?:${asked}) )`),
    after: new RegExp(`^ ?(?:${asked}) `),
    before: new RegExp(` (?:${either.join('|')}|(?:${asked}) ${OF})${mention}$`),
  };
}

/** The French and Dutch "type", which comes first there. The English one may be a request: "Type your phone number". */
const TYPE_FIRST = 'type(?= (?:telephone(?! number)|portable|telefoon|mobiel|adres))';
/** In a name, the code that a site sends to a phone or an email address to check it, which comes last or, in the second list, first. */
const SENT_CODE = 'otp|(?:verification|confirmation|security|sms) code|(?:dogrulama|onay) kodu|(?:bestaetigungs|bestatigungs|verifizierungs|verificatie|bevestigings)code';
const SENT_CODE_FIRST = 'cod(?:igo|e|ice) (?:verifica|conf[ei]rma)[a-z]*';

const ABOUT_PHONE = about(ANY_PHONE, [
  'model|brand|make(?! sure )|manufacturer|type|kind(?= of )|imei|serial|(?:device|network)(?! (?:phone )?number )|carrier|provider|operator|system|os(?= (?:of |and |or |, |version |$))|plan|contract|problem|issue|fault|damage|condition|repair',
  'storage|memory|capacity|size(?= (?:of |and |or |in |, |$))|case(?! of )|lines|notes|passcode|password|pin|time|reason|availability',
  'model(?:i|iniz)|marka(?:si|niz)?|tip(?:i|iniz)?|tur(?:u|unuz)?|renk|rengi|operator(?:u|unuz)|tarife(?:si|niz)?|sorun(?:u|unuz)?|ariza(?:si)?|durumu?|hafiza(?:si)?|sifre(?:si)?|saat|saati|saatleri|tamiri?',
  'modell|marke|hersteller|typ|art|farbe|anbieter|tarif|vertrag|zustand|speicher|defekt|schaden|reparatur|zeit|zeiten|zeitraum|uhrzeit',
  'aanbieder|abonnement|probleem|staat(?= (?:van |$))|defect|schade|reparatie|toestel|hoesje|verzekering|tijd|tijdstip',
  'reparacion|reparation|riparazione|reparo|conserto',
  SENT_CODE,
], [
  'time to',
  'modelo|marca|tipo|colou?r|operadora?|contrato|problema|estado|averia|hora|horarios?',
  `modele|marque|couleur|operateur|forfait|contrat|probleme|etat|panne|heure|horaires?|${TYPE_FIRST}`,
  'modello|colore|operatore|gestore|contratto|stato|guasto|difetto|ora|orario?|cor|plano|defeito|avaria',
  'merk|soort|kleur|provider(?= (?:telefoon|mobiel))',
  SENT_CODE_FIRST,
]);

/** What a form can ask about each kind instead of asking for it. @type {Record<string, ReturnType<typeof about>|undefined>} */
export const ABOUT = {
  phone: ABOUT_PHONE,
  phone_part: ABOUT_PHONE,
  email: about(ANY_EMAIL, [
    'frequency|interval|format|type|kind(?= of )|language|topic|subject|title|head(?:ing|line)|message|body|content|notes|code|pin|template|signature|preferences?|provider|platform|software|host|server|volume|reason',
    'siklik|sikligi|formati|bicim|bicimi|tip|tipi|tur|turu|dil|dili|konu|konusu|baslik|basligi|mesaj|mesaji|icerik|icerigi|kodu?',
    'haeufigkeit|haufigkeit|frequenz|typ|art|sprache|thema|betreff|titel|inhalt|nachricht',
    'frequentie|formaat|taal|onderwerp|inhoud|bericht',
    SENT_CODE,
  ], [
    'frecuencia|formato|tipo|idioma|tema|asunto|titulo|mensaje|contenido|codigo',
    'frequence|langue|sujet|objet|titre|contenu',
    'frequenza|lingua|argomento|oggetto|titolo|messaggio|contenuto|codice|frequencia|assunto|mensagem|conteudo|soort',
    SENT_CODE_FIRST,
  ]),
  address: about(ANY_ADDRESS, ['type|kind(?= of )|tip|tipi|tur|turu|typ|art', SENT_CODE], [`tipo|soort|${TYPE_FIRST}`, SENT_CODE_FIRST]),
};

/** "We", or a verb that says it: "¿Qué teléfono usamos?". */
const WE = 'we|wir|wij|nous|[a-z]+(?:[aei]mos|iamo)';
/** What says of "which phone" that it will be called or written to, in eight languages: a word for a call or a message. */
const CALLS = [
  'call(?:s|ed)?|calling(?! about)|reach(?:ed|able)?|ring|text|sms|whatsapp|joindre|falar|ruckruf|rueckruf',
  '(?:[ck]onta|erreich|anruf|ulas|ara|llam|localizar|r?appel|chiam|raggiung|lig|bel|bereik|iletisim|gorusel|joign)[a-z]*',
].join('|');
/** "for", which says it right after the phone: "Quel téléphone pour le livreur ?". */
const FOR = 'for|fur|fuer|pour|para|per|voor';
/** The Turkish "to the phone" and "from the phone": "Hangi telefona yazalım?". */
const TO_PHONE = 'telefon(?:a|dan)';
/** What somebody does with a device, "Which phone can we repair for you?", but not the Spanish "repartidor", who brings a parcel. */
const REPAIRS = 'fix|(?:repair|r[ei]par(?!t))[a-z]*';
/**
 * "Which phone do you have?" and "Hangi model telefon kullanıyorsunuz?" ask for a device, unless the text names a number
 * or says that the phone will be called: "Which phone may we call?". "We" and "for" say so too, but not of something to
 * repair: "Which phone can we repair for you?". "About" or "for" may stand before: "Um welches Handy geht es?", "For which
 * phone do you need a cover?".
 */
export const WHICH_DEVICE = new RegExp(`^ (?:(?:about|um|om|de|di|${FOR}) )?(?:which|what|hangi|welches?|welke|que|quel|quale?|che) (?:(?:model|brand|make|marka) )?(?:(?!\\S*num|${TO_PHONE} )(?:${ANY_PHONE}) )+(?!(?:${ANY_PHONE}|${NUMBER}|no|nr) |(?:.* )?(?:${CALLS}) )(?=(?:.* )?(?:${REPAIRS}) |(?!(?:${FOR}) |(?:.* )?(?:${WE}) ))`);

const CODE_WORDS = 'otp|pin|code|codigo|codice|kod[a-z]*|[a-z]+code';
/** A word for a code in a label. */
export const CODE = has(CODE_WORDS);
const PLACE = `${ANY_PHONE}|${ANY_EMAIL}|${ANY_ADDRESS}|[a-z]*(?:${NUMBER})`;
/** The number or the address that a code goes to. */
export const CODE_PLACE = has(PLACE);
/** What says that the code is a part of a phone number: "Enter your country code". */
export const OF_A_PLACE = has(`country|area|dial(?:l?ing)?|international|internacional|internazionale|pais|pays|paese|ulke[a-z]*|alan|lae?ndercode|${PART_ONLY}`);
const TO_COME = [
  'where|wohin|nereye|donde|dove|onde|waar',
  'send|receive|get|senden|schicken|zu erhalten|sturen|ontvangt|te ontvangen|enviar|recibir|receber|envoyer|recevoir|inviare|ricevere|al(?:mak|aca[gk][a-z]*)|gonder(?:elim|ilir|(?:il)?ec[a-z]*)',
  '(?:ll|will) text|kommt|(?:envia|manda)remos|recibiras|recebera|enverrons|recevrez|(?:invie|mande)remo|riceverai|gelecek(?:tir)?',
  'will be (?:sent|texted|e ?mailed)|wird (?:[a-z]+ )*(?:(?:zu)?ge|ver)(?:sendet|schickt)|wordt (?:[a-z]+ )*(?:gestuurd|verzonden)|(?:sera|etre) env[a-z]*|se enviara|(?:sara|verra) inviato',
].join('|');
/** What asks where to send it or says that it will come: "Where should the code be sent?", "Recevoir le code", "OTP will be sent to this number". */
export const SEND_TO = has(TO_COME);
/**
 * What may stand between the word for a code and the one for typing. With a number, a comma or a word that says that the
 * code will come between them, something else is typed: "Für den Code Handynummer eingeben", "Enter digits only, no code",
 * "Enter your WhatsApp to receive a code".
 */
const TYPED = `(?:(?!(?:${PLACE}|${TO_COME}|,) )\\S+ )*`;
/** What asks to type it: "Enter a 6-digit code", "Saisissez le code", "Code aus der SMS eingeben". */
export const TO_TYPE = new RegExp([
  ` (?:enter|type|input|geben|gib|voer|vul|introdu[a-z]*|ingres[a-z]*|escrib[a-z]*|saisi[a-z]*|entre[rz]|inseri[a-z]*|digit[ae]|insira|informe) ${TYPED}(?:${CODE_WORDS}) `,
  ` (?:${CODE_WORDS}) ${TYPED}(?:ein(?:geben|tragen)|in(?:voeren|vullen)|gir(?:in(?:iz)?)?|yazin(?:iz)?) `,
].join('|'));
/** What says that a site sent it: "Code you received", "Telefonunuza gelen kod". */
export const WAS_SENT = has([
  'sent|texted|e ?mailed|received|gelen|gonder(?:ilen|ildi|di[gk][a-z]*)|erhalten(?! eine)|(?:zu)?ge(?:sendet|schickt)|ontvangen|verzonden|gestuurd',
  'enviad[oa]|enviamos|recibido|recebido|recu|envoye|ricevuto|inviato',
].join('|'));
/** What says that it checks a phone or an email address: "6-digit code", "Code aus der SMS". */
export const FOR_A_CHECK = has([
  'otp|sms|text message|digit (?:[a-z]+ )?(?:code|pin)|verif(?:y|ication)|confirm(?:ation)?|security|haneli|dogrulama|onay',
  'one time|tek kullanimlik|einmaliger|eenmalige|solo uso|uso unico|usage unique|monouso',
  '(?:bestaetigungs|bestatigungs|verifizierungs|sicherheits|einmal|verificatie|bevestigings|beveiligings)code|stellige[nr]?',
  '(?:verific|confirm)ac(?:ion|ao)|verifica|conferma|seguridad|securite|sicurezza|seguranca',
].join('|'));
/** "A" before the word for a code. Unless it was sent or is to be typed, that one is still to come: "Te enviaremos un código por SMS". */
export const A_CODE = / (?:an?|ein(?:e[nm]?)?|un|um|een|bir) (?:\S+ ){0,3}$/;

/** "or" between two things that one field takes. The Dutch one is the English "of", so it needs a Dutch word beside it. */
const OR_WORDS = 'or|oder|bzw|od|veya|ya da|ou?|oppure|(?<=(?:telefoon|nummer|mobiel|mailadres|gebruikersnaam) )of|of(?= (?:telefoon|mobiel|e ?mailadres|gebruikersnaam|(?:woon)?plaats|(?:[0-9]+ )?[a-z]*nummer) )';
export const OR = has(OR_WORDS);
/** Words of a Portuguese text. There "o" is "the" and not, as in Spanish and Italian, "or": "E-mail que será o seu login". */
export const IN_PORTUGUESE = has('com|do|receb[a-z]*|seu|mesmo|tambem|(?:e|para|sera) o');
/** All up to a word for what the thing named before it is for: "Email for news or a promo code" asks for one. A phone "for contact" or "für Rückfragen" is just a phone. */
export const UP_TO_FOR = new RegExp(`^.* (?:${FOR}) (?![ck]onta|rue?ckfragen)`);
/** With an "or" in the text, a comma stands between two things of one list as well: "phone number, username or email". */
export const OR_COMMA = has(`,|${OR_WORDS}`);
/** What a visitor logs in with beside an email address or a phone number: a user name, or the number of a booking or one that a shop or a club gave them. */
const LOGIN = has([
  'username|user name|userid|login|handle|reference|kullanici adi|benutzername|nutzername|anmeldename|usuario|identifiant|utilisateur|pseudo(?:nyme)?|utente|gebruikersnaam|inlognaam',
  '(?:customer|client|member|membership|account|card|musteri|uye) (?:number|no|numarasi)|(?:kunden|mitglieds|klant|lid)nummer|(?:numero|no|code|codigo|codice) (?:(?:de|do) )?(?:client[ei]?|socio)',
].join('|'));
/** An ID, or the number of an identity or tax paper: "CPF ou e-mail". */
const ID = has('id|cpf|cnpj|dni|nif|rut|cedula|documento|matricula|kimlik|codice fiscale|partita iva');
/**
 * What a field takes beside an email address: a number or a code of any kind, or an account to write to. "no" is a number
 * only at the end or before "of": "no spam", "no trabalho". The Portuguese and Italian words for a code are left out,
 * because "o" is "the" as well: "E-mail para receber o código".
 */
const OTHER_THAN_EMAIL = has(`${NUMBER}|no(?= (?:d[eo] |$))|n|[a-z]*n(?:umme)?r|code|kodu|whatsapp|skype|telegram`);
/**
 * What the two sides of an "or" can name, in groups: who somebody is, where, and an email address or something else to
 * write or type ("Email or student number"; "Phone or fax number" and "House name or number" are one thing). One of each
 * group is no choice between two things: "Phone with or without country code", "City or town name". An ID stands apart
 * only from an email and a phone: beside a user name it is one, and beside a name the paper that has it ("Name on
 * passport or ID", "Nombre según pasaporte o DNI").
 * @type {readonly (readonly (readonly [kind: string, words: RegExp, ...unknown[]])[])[]}
 */
export const SIDES = [
  [['email', has(ANY_EMAIL)], ['phone', NAMES_PHONE], ['login', LOGIN], ['name', has(`${NAME}|nickname`)]],
  [['email', has(ANY_EMAIL)], ['phone', NAMES_PHONE], ['id', ID]],
  [...KINDS.filter(([kind]) => ['address', 'postal_code', 'city', 'country'].includes(kind)), ['city', has('ort|commune|localidad|poblacion|woonplaats')], ['state', has('state|province|county')]],
  [['email', has(ANY_EMAIL)], ['other', OTHER_THAN_EMAIL]],
];

/**
 * In a label, "type" after the phone or the email that goes on with more words is a request and no kind of phone: "Phone
 * type digits only", but not "Phone type", "Phone type or model", "Phone type you use".
 */
export const REQUEST = new RegExp(`(?<= (?:${ANY_PHONE}|${ANY_EMAIL}|${NUMBER}|no|address)) type (?!(?:and|or|you) |$)`);
