// What a form field asks for (rule set 0.3.11): names, ids, labels and elements that must be found and ones that must not,
// in the eight languages the form checks know. Every word and every part of the rule has a row that fails without it.

import assert from 'node:assert/strict';
import { test } from 'node:test';

import { fieldKind, nameWords, personalPurpose, takesEither } from '../../../plugin/server/src/checks/cro/field-purpose.js';

/** @typedef {import('../../../plugin/server/src/types.js').ControlRecord} ControlRecord */

/** A text field with a name, unless `more` says otherwise. @param {string|null} name @param {Partial<ControlRecord>} [more] @returns {ControlRecord} */
const field = (name, more = {}) => ({ form: 0, tag: 'input', type: 'text', name, id: null, autocomplete: null, named_by: 'none', paste_blocked: false, line: 1, ...more });
/** @type {Partial<ControlRecord>} */
const LIST = { tag: 'select', type: 'select' };
/** @type {Partial<ControlRecord>} */
const NUMBER = { type: 'number' };
/** @param {string} text */
const words = (text) => text.trim().split(/\s+/);
/** @param {string} text */
const lines = (text) => text.trim().split('\n').map((line) => line.trim());

/** Every name asks for the kind of its row. @param {Record<string, string>} rows @param {Partial<ControlRecord>} [more] */
function namesAskFor(rows, more) {
  for (const [kind, names] of Object.entries(rows)) for (const name of words(names)) assert.equal(personalPurpose(field(name, more)), kind, `${name} asks for ${kind}`);
}
/** No name asks for a detail of the visitor. @param {string} names @param {Partial<ControlRecord>} [more] */
function namesAskForNothing(names, more) {
  for (const name of words(names)) assert.equal(personalPurpose(field(name, more)), null, `${name} asks for something else`);
}
/** What a field with this name asks for under each of the labels, one a line. @param {string} name @param {string|null} kind @param {string} labels */
function labelsSay(name, kind, labels) {
  for (const label of lines(labels)) assert.equal(personalPurpose(field(name, { label })), kind, `${name}, labelled "${label}"`);
}

test('the visitor\'s own details are found by the names that forms give them, in eight languages', () => {
  namesAskFor({
    email: `email e-mail e_mail EMAIL email_address emailAddress emailaddress your-email contact[email] customer[email] txtEmail ContactModel.Email ctl00$ContentPlaceHolder1$txtEmail
      email_confirm email-footer email_newsletter newsletter_email email_mobile mail mail_adresi mail_adresse eposta e-posta e_posta_adresi correo correo_electronico courriel adresse_email indirizzo_email endereco_email epost
      emailadres e-mailadres emailadresse mailadres mailadresse`,
    phone: `phone customer_phone phone_number phoneNumber phonenumber your-phone contact[phone] billing_phone shipping_address[phone] phone_day phone_mobile phone-widget daytime_phone company_phone txtPhone telephone tel tel_no
      phone_number__with_country_code_
      telefon telefon_no telefon_privat telefonnummer cep_telefonu ev_telefonu ceptel cep_tel ceptelefon ceptelefonu telefono numero_de_telefono telefono_movil telefone telefoon telefoonnummer cellphone gsm handy handynummer mobilnummer
      celular cellulare telemovel mobile customer_mobile mobileNumber mobil mobiel movil cell portable`,
    name: `name name-mobile user[name] full_name fullname first_name firstName firstname applicant[first_name] last_name lastname fname lname surname givenname familyname ad_soyad adsoyad soyad soyadi vorname nachname nombre apellido apellidos
      prénom nom nome cognome sobrenome isim voornaam achternaam naam`,
    address: 'address billing_address address-mobile address_1 address1 addr street adres adresi adresse strasse straße STRAẞE direccion endereco indirizzo address[state]',
    postal_code: 'zip zip-mobile zipcode postcode postal postalcode plz postleitzahl codigopostal codepostal posta_kodu postakodu',
    city: 'city town sehir ilce ciudad ville stadt citta cidade plaats',
    country: 'country ulke pais pays paese',
    card_number: 'card_number cardnumber cc_number ccnumber credit_card creditcard kart_no kartno kart_numarasi kartnumarasi',
    username: 'username kullanici_adi kullaniciadi',
  });
});

test('a name that asks for something about a phone, an email or an address does not ask for the visitor\'s own', () => {
  // English, Turkish, German and Dutch: the word for it comes last.
  namesAskForNothing(`phone_model phoneBrand phone_make phone_manufacturer phone_type kind_of_phone phone_imei phone_serial phone_device phone_carrier mobile_network phone_provider phone_operator phone_system phone_os phone_plan phone_contract
    phone_problem phone_issue phone_condition phone_storage phone_passcode phone_password phone_pin phone_time phone_otp phone_verification_code phone_confirmation_code phone_security_code phone_sms_code phone_color phone_colour mobile_model cell_type
    phone_fault phone_damage phone_capacity phone_memory phone_size phone_size_in_inches size_of_phone os_of_phone phone_os_version phone_repair_date phone_case phone_lines phone_notes phone_call_reason phone_availability best_time_to_phone smartphone_model
    email_frequency email_interval email_format email_type kind_of_email email_language email_topic email_body email_content email_code email_template email_signature email_preference email_preferences email_provider monthly_email_volume
    email_title email_heading email_headline email_reason email_notes email_pin email_platform email_software email_host mail_server email_otp email_verification_code address_type kind_of_address mobile_app`);
  namesAskForNothing(`telefon_modeli telefon_marka telefon_markası telefon_tip telefon_tipi telefon_tur telefon_turu telefon_renk telefon_rengi gsm_operatoru telefon_tarife telefon_tarifesi telefon_sorun telefon_sorunu telefon_ariza telefon_arizasi
    telefon_durum telefon_durumu telefon_hafiza telefon_hafizasi telefon_sifre telefon_sifresi telefon_saat telefon_saati telefon_saatleri telefon_tamir telefon_tamiri telefon_gorusme_saati telefon_dogrulama_kodu telefon_onay_kodu eposta_siklik eposta_sikligi eposta_formati eposta_bicim eposta_bicimi eposta_tip eposta_tipi eposta_tur eposta_turu eposta_dil eposta_dili eposta_konu eposta_konusu eposta_baslik eposta_basligi eposta_mesaj eposta_mesaji eposta_icerik eposta_icerigi
    eposta_kod eposta_kodu eposta_onay_kodu eposta_bulten_sikligi adres_tip adres_tipi adres_tur adres_turu
    address_verification_code direccion_codigo_verificacion`);
  namesAskForNothing(`handy_modell handy_marke handy_hersteller telefon_typ telefon_art handy_farbe handy_anbieter handy_tarif handy_vertrag handy_zustand handy_speicher handy_defekt handy_schaden handy_reparatur telefon_zeit telefon_zeiten telefon_zeitraum telefon_uhrzeit telefon_bestaetigungscode
    telefon_bestätigungscode telefon_verifizierungscode email_haeufigkeit email_häufigkeit email_frequenz email_typ email_art email_sprache email_thema email_betreff email_titel email_nachricht email_inhalt email_bestaetigungscode adresse_typ adresse_art`);
  namesAskForNothing(`telefoon_aanbieder telefoon_abonnement telefoon_probleem telefoon_staat telefoon_defect telefoon_schade telefoon_reparatie telefoon_toestel telefoon_hoesje telefoon_verzekering telefoon_tijd telefoon_tijdstip telefoon_verificatiecode telefoon_bevestigingscode email_frequentie email_formaat email_taal email_onderwerp email_inhoud email_bericht`);
  // Spanish, French, Italian and Portuguese, and some Dutch words: it comes first, and in a name on either side.
  namesAskForNothing(`modelo_telefono telefono_modelo marca_telefono tipo_telefono color_telefono color_phone operador_telefono operadora_telefono contrato_telefono problema_telefono estado_telefono averia_telefono hora_telefono horario_telefono horarios_telefono
    codigo_verificacion_telefono telefono_codigo_confirmacion movil_reparacion app_movil
    frecuencia_correo formato_correo tipo_correo idioma_correo tema_correo asunto_correo titulo_correo mensaje_correo contenido_correo codigo_correo codigo_verificacion_correo tipo_direccion`);
  namesAskForNothing(`modele_telephone telephone_modele marque_telephone couleur_telephone operateur_telephone forfait_telephone contrat_telephone probleme_telephone etat_telephone panne_telephone heure_telephone horaire_telephone horaires_telephone type_telephone
    type_portable code_verification_telephone telephone_reparation
    frequence_courriel langue_courriel sujet_courriel objet_courriel titre_courriel contenu_courriel type_adresse`);
  namesAskForNothing(`modello_telefono colore_telefono operatore_telefono gestore_telefono contratto_telefono stato_telefono guasto_telefono cellulare_difetto cellulare_riparazione ora_telefono orario_telefono orari_telefono codice_verifica_telefono codice_conferma_telefono frequenza_email lingua_email
    argomento_email oggetto_email titolo_email messaggio_email contenuto_email codice_email tipo_indirizzo`);
  namesAskForNothing(`modelo_telefone cor_telefone plano_telefone defeito_telefone telemovel_avaria celular_reparo celular_conserto marca_celular frequencia_email assunto_email mensagem_email conteudo_email tipo_endereco merk_telefoon soort_telefoon kleur_telefoon type_telefoon type_mobiel provider_telefoon
    provider_mobiel soort_email soort_adres type_adres`);
  // A word of the number or the address stands between, or "of".
  namesAskForNothing(`phone_number_type phone_no_type telefon_nr_typ telefoon_nummer_type telefon_numarasi_tipi telefono_numero_tipo phone_call_time phone_12_model email_address_type email_adres_type email_adresse_typ mail_adresi_turu
    email_newsletter_format email_notification_type type_of_phone frequency_of_email modelo_de_telefono`);
});

test('of a name written as a path, the last part counts alone when it names the phone or the email', () => {
  // The parts before it name the form or the group: a contract, a message, the settings.
  namesAskFor({
    email: 'mensaje[email] ctl00$contenido$email email_preference[email] email_type[email][]',
    phone: 'contrat[telephone] contrato[telefono] Modelo.Telefono panne:telephone phone_plan[phone] phone_plan[mobile]',
  });
  namesAskForNothing('phone[model] phone.type email[frequency] contact[phone_model] Contact.PhoneModel user[email_frequency] email_frequency[0] email_type[value]');
  // Words that make a field something else count wherever they stand.
  namesAskForNothing('product[email] coupon[email] search[phone]');
});

test('a word that the rule does not know, or that stands before the phone or the email, changes nothing', () => {
  // `phone_name` and its like can be read both ways (the name of a phone, the phone of a name): the spec has them as known limits.
  namesAskFor({
    phone: `phone_x phone_name phone_company phone_service phone_format phone_content phone_language ContactModel.Phone model_phone Model.Phone brand_phone provider_phone type_phone operator_phone otp_phone sms_code_phone country_phone area_phone
      prefix_phone`,
    email: 'email_x email_client email_service email_model email_time provider_email Model.Email type_email body_email content_email verification_code_email',
    address: 'address_format address_model',
  });
});

test('the label says when something about the phone, the email or the address is asked for', () => {
  labelsSay('phone', null, `Phone model
    What type of phone do you have?
    Model of your phone
    Your phone’s make
    Mobile phone brand
    Phone make/model
    Telefonunuzun modeli
    Telefon modeliniz
    Telefon markanız
    Telefon tipiniz
    Telefon türünüz
    Telefon operatörünüz
    Telefon tarifeniz
    Telefon sorununuz
    Handymodell
    Handy-Bestätigungscode
    Modell Ihres Handys
    Marke deines Telefons
    Marke des Telefons
    Modell vom Handy
    Typ von Telefon
    Marca y modelo del teléfono
    Código de verificación del teléfono
    Marque du téléphone
    Modèle de votre téléphone
    Code de vérification du téléphone
    Modello di telefono
    Codice di verifica del telefono
    Modelo do seu telefone
    Merk van uw telefoon
    Type telefoonnummer
    2. Phone model
    Condition of the phone
    Best time to phone
    What brand is your phone?
    Welche Marke ist Ihr Handy?
    What kind of phone do you have?
    Phone size and colour
    Telefonunuz hangi model?
    ¿De qué marca es tu teléfono?
    De quelle marque est votre téléphone ?
    Defekt am Handy`);
  // Which one somebody has, and not the number they can be called at.
  labelsSay('phone', null, `Which phone?
    Which phone fell into the water?
    What model phone do you have?
    What make phone do you have?
    What brand phone do you use?
    Which iPhone do you have?
    Hangi marka telefon kullanıyorsunuz?
    Welches Smartphone haben Sie?
    Welche Smartphones nutzen Sie?
    What mobile phone do you use?
    Hangi telefonu kullanıyorsunuz?
    Hangi telefonu görüşmede kullanıyorsunuz?
    Welches Handy haben Sie?
    Welche Handys nutzen Sie?
    Um welches Handy geht es?
    About which phone are you asking?
    For which phone do you need a cover?
    Für welches Handy suchen Sie eine Hülle?
    Om welke telefoon gaat het?
    ¿De qué móvil se trata?
    De quel téléphone s'agit-il ?
    Di quale telefono si tratta?
    Welke telefoon heeft u?
    ¿Qué teléfono tienes?
    Quel téléphone avez-vous ?
    Quale telefono hai?
    Che telefono hai?
    Qual telefone você usa?`);
  // What a phone is, in brackets or after a colon.
  labelsSay('phone', null, `Phone (make and model)
    Phone (brand, model)
    Phone: model
    Phone [Model]
    Telefon (marka ve model)
    Handy (Marke und Modell)
    Handy: Hersteller und Modell
    Teléfono (marca y modelo)
    Téléphone (marque et modèle)
    Telefono (modello)
    Telefoon (merk en type)`);
  labelsSay('email', null, `Email subject
    Your e-mail message
    Frequency of our emails
    Format of your e-mail
    Frequency of our e-mails
    E-postanızın dili
    Epostanızın dili
    Soort e-mailadres
    Format der E-Mail
    Format Ihrer E-Mail
    Häufigkeit deiner Mails
    Frecuencia de los correos
    Fréquence des courriels
    Oggetto della mail
    Oggetto dell’e-mail
    Frequenza delle e-mail`);
  labelsSay('address', null, `Adresstyp
    Adresinizin türü
    Type d’adresse`);
});

test('a label that asks for the code a site sent, and not for the phone or the email itself, asks for no detail of the visitor', () => {
  for (const name of ['phone_code', 'phone', 'mobile', 'email']) {
    labelsSay(name, null, `Verification code
      Confirmation code
      Security code
      OTP
      Enter the code we sent to your phone
      As a last step, the 6-digit code
      Code you received
      Code we texted you
      We sent you a code
      We have texted you a code. Enter it here
      A code was sent to your phone
      Code we emailed you
      Code we e-mailed you
      Code from the SMS
      Code from the text message
      Enter a 6-digit code
      Type the code
      Input the code
      Enter the code you receive on your phone
      One-time code
      Verify code
      Confirm the code
      PIN sent to your phone
      6-digit code
      4-digit access code
      4 digit PIN
      Doğrulama kodu
      Onay kodu
      6 haneli kod
      Telefonunuza gelen kod
      Telefonunuza gönderilen kod
      Telefonunuza gönderdiğimiz kod
      Telefonunuza bir kod gönderdik
      Size bir kod gönderildi
      Kodu gir
      Kodu girin
      Kodu giriniz
      Kodu yazın
      Kodu yazınız
      Tek kullanımlık kod
      Telefonunuza gelecek doğrulama kodu
      SMS ile alacağınız kod
      E-postanıza gelen kod
      Bestätigungscode
      Bestaetigungscode
      Verifizierungscode
      Code, den Sie erhalten haben
      Code, den wir gesendet haben
      Code, den wir Ihnen geschickt haben
      Wir haben Ihnen einen Code geschickt
      Code, der Ihnen zugeschickt wurde
      Code eingeben
      Geben Sie einen Code ein
      Code aus der SMS eingeben
      Code eintragen
      Gib den Code ein
      Sicherheitscode
      Einmalcode
      Einmaliger Code
      6-stelliger Code
      6-stellige PIN
      Verificatiecode
      Bevestigingscode
      Ontvangen code
      Verzonden code
      Code die wij hebben gestuurd
      Voer de code in
      Vul een code in
      Code invoeren
      Code invullen
      Eenmalige code
      Beveiligingscode
      Código de verificación
      Código de confirmación
      Código enviado a tu teléfono
      Código que te enviamos
      Código recibido
      Introduce un código
      Ingresar el código
      Escribir el código
      Código de seguridad
      Código de un solo uso
      Code de confirmation
      Saisissez le code
      Entrez un code
      Entrer le code
      Code de sécurité
      Code à usage unique
      Code reçu
      Code envoyé
      Codice di verifica
      Codice di conferma
      Codice ricevuto
      Codice inviato
      Inserisci un codice
      Digita il codice
      Codice di sicurezza
      Codice monouso
      Código de verificação
      Código de confirmação
      Código recebido
      Digite o código
      Insira um código
      Informe o código
      Código de segurança
      Código de uso único`);
  }
  // Where to send it, or a code of another kind.
  labelsSay('phone', 'phone', `Enter your phone number to receive a verification code
    Telefon numaranız, doğrulama kodu göndereceğiz
    Doğrulama kodu göndereceğiz
    Doğrulama kodu gönderelim
    Send me the security code
    We’ll text you a verification code
    We’ll text you the verification code
    We will text you the verification code
    We’ll email you the verification code
    We confirm it with an SMS code
    To receive the code, enter your phone number
    To receive the code enter your phone number
    Enter your WhatsApp to receive a code
    Digite seu WhatsApp para receber o código
    Kodun gönderileceği hattı girin
    Kod almak için hattınızı girin
    Type digits only, we’ll text you a code
    Enter digits only, no code
    Um den Bestätigungscode zu erhalten, Handynummer eingeben
    Um den Code zu erhalten Handynummer eingeben
    Für den Code Handynummer eingeben
    Ein Code geht per SMS an Sie
    Om de verificatiecode te ontvangen, vul je nummer in
    Der Bestätigungscode kommt per SMS
    Der Bestätigungscode wird per SMS verschickt
    Doğrulama kodunu alacağınız hat
    Doğrulama kodu SMS ile gönderilir
    Te mandaremos el código de verificación
    Ti manderemo il codice di verifica
    Un code de vérification va vous être envoyé
    El código se enviará por SMS
    Il codice verrà inviato via SMS
    O código será enviado por SMS
    Wir schicken den Bestätigungscode an diese Nummer
    U ontvangt de verificatiecode per sms
    Doğrulama kodu SMS ile gelecek
    Doğrulama kodu SMS ile gelecektir
    Te enviaremos el código de verificación
    Recibirás el código de verificación
    Nous vous enverrons le code de vérification
    Vous recevrez le code de vérification
    Ti invieremo il codice di verifica
    Riceverai il codice di verifica
    Você receberá o código de verificação
    You will receive an SMS code
    We’ll text you an SMS code
    We text you a one-time security code
    OTP will be sent to this number
    Verification code will be sent to this number
    A one-time code will be texted to you
    A one-time code will be emailed to you
    A one-time code will be e-mailed to you
    Doğrulama kodunu nereye gönderelim?
    Doğrulama kodu nereye gönderilsin?
    Doğrulama kodu gönderilecek hat
    Doğrulama kodu için numara
    Enter your number to receive a verification code
    Phone for the verification code
    Nummer für den Bestätigungscode
    Rufnummer für den Bestätigungscode
    Número para el código de verificación
    Where should we send your security code?
    Where should the code be sent?
    Receive the verification code
    Get the verification code
    Wohin sollen wir den Bestätigungscode senden?
    Wohin soll der Code geschickt werden?
    Waar moeten we de verificatiecode heen sturen?
    Waar moet de verificatiecode heen?
    De verificatiecode sturen
    Où envoyer le code de vérification ?
    Où le code doit-il être envoyé ?
    Envoyer le code de confirmation
    Bestätigungscode senden
    Ein Bestätigungscode kommt per SMS
    Wir schicken Ihnen einen Code per SMS
    Wir schicken Ihnen eine PIN per SMS
    Wir schicken Ihnen eine SMS mit einem Code
    Sie bekommen eine PIN per SMS
    Bestätigungscode wird an diese Nummer geschickt
    Ein Code wird Ihnen zugesendet
    Sie erhalten einen Code per SMS
    U ontvangt een code per sms
    Je krijgt een code per sms
    De verificatiecode wordt naar dit nummer gestuurd
    De verificatiecode wordt verzonden
    SMS ile bir kod yolluyoruz
    SMS ile kod alacaksınız
    Doğrulama kodu gönderilecek
    Dove inviamo il codice di verifica?
    ¿Dónde quieres que te enviemos el código de verificación?
    Para onde enviamos o código de verificação?
    Recevoir le code de confirmation
    Vous recevrez un code par SMS
    Le code de confirmation sera envoyé à ce numéro
    Enviar el código de verificación
    Recibir el código de verificación
    Te enviaremos un código por SMS
    Te llegará un código por SMS
    El código de verificación se enviará a este número
    Receber o código de verificação
    Você receberá um código por SMS
    Vai chegar um código por SMS
    O código de verificação será enviado para este número
    Inviare il codice di verifica
    Ricevere il codice di verifica
    Ti invieremo un codice via SMS
    Il codice di verifica verrà inviato a questo numero
    Il codice di verifica sarà inviato a questo numero
    Your code`);
  labelsSay('email', 'email', `Email for the confirmation code
    Address for the confirmation code`);
  labelsSay('card_number', 'card_number', 'Security code');
  // The code of an address is its postal code.
  labelsSay('address[zip]', 'address', `Enter your ZIP code
    Confirm your ZIP code
    5-digit ZIP code
    Enter your PIN code
    Posta kodunuzu girin
    Introduce tu código postal
    Vul uw postcode in`);
});

test('a label with other words, or that says so later on, leaves a real field found', () => {
  labelsSay('phone', 'phone', `Phone number *
    Best number to call you
    How can we reach you?
    Type your phone number
    Type telephone number
    Phone number for questions about your phone contract
    What is your phone number?
    Phone [type digits only]
    Phone number: type digits only
    Phone; time to call: mornings
    What is your phone? Type it here
    Call me on my phone! Time matters
    Phone (time to call: mornings)
    Phone – time to call: mornings
    Phone—time to call: mornings
    Phone - time to call: mornings
    Phone no. Time to call: mornings
    Mobile device number
    Mobile device phone number
    Mobile network number
    Phone & time to call
    Phone + time to call
    Telefon & Uhrzeit
    Phone, time to call
    Phone, country code first
    Telefon für Rückfragen zum Modell
    Teléfono y horario de contacto
    电话号码`);
  labelsSay('email', 'email', `Type your email here
    Email (format: name@example.com)
    Email [format: name@example.com]
    Email: format name@example.com
    Your email? Format: name@example.com
    Email extension
    Content updates
    Name of the account's email`);
});

test('a short word that means something else in another language leaves a real field found', () => {
  labelsSay('phone', 'phone', `Telefon numaranız size dönüş yapabilmemiz için
    Telefonunuz, size ulaşmamız için
    Hangi telefondan size ulaşabiliriz?
    Teléfono os llamamos nosotros
    ¿A qué teléfono os llamamos?
    Welk telefoonnummer staat op uw factuur?
    Telefon Kind
    Phone make sure it is correct
    In case of emergency phone`);
  labelsSay('email', 'email', 'E-Mail Kind');
  labelsSay('address', 'address', 'Adresse Kind');
  // "o" is "or" in Spanish and Italian and "the" in Portuguese.
  labelsSay('email', 'email', `E-mail que será o seu login
    E-mail que será o login
    E-mail que recebe o login
    E-mail que receberá o login
    E-mail com o login ou senha
    E-mail será também o usuário
    E-mail, o mesmo usado no login
    E-mail, vira o seu login
    E-mail para o login
    E-mail e o login
    E-mail com o login
    E-mail para receber o documento
    E-mail que usa o número do pedido`);
  labelsSay('telefone', 'phone', 'Telefone com o nome do responsável');
  labelsSay('email', null, `Tu correo o teléfono será tu usuario
    La tua e-mail o il numero di telefono`);
});

test('"which phone" asks for the number when the label names one or says that it will be called', () => {
  labelsSay('phone', 'phone', `Which phone number do you have?
    What phonenumber do you have?
    What mobile phonenumber do you have?
    What phone no. do you have?
    Welke telefoon nr. heeft u?
    On which phone may we call you?
    ¿A qué teléfono te llamamos?`);
  labelsSay('phone', 'phone', `What phone can we use?
    Which phone to call?
    What phone do you want to be called on?
    What phone would you like calls on?
    Which phone are you calling from?
    What phone is best to reach you?
    Which phone can you be reached on?
    What phone are you reachable at?
    Which phone should I ring?
    Which phone should the driver text?
    What phone do you want to be contacted on?
    Hangi telefonunuzdan ulaşalım?
    Hangi telefonu arayalım?
    Hangi telefonunuzla iletişim kuralım?
    Hangi telefondan sizi bulabiliriz?
    Hangi telefona mesaj atalım?
    Welches Telefon sollen wir nutzen?
    Welches Telefon soll der Fahrer anrufen?
    Welches Telefon passt für den Rückruf?
    Welches Telefon passt für den Rueckruf?
    Welches Telefon ist für den Kontakt?
    Welches Telefon ist am besten erreichbar?
    Welches Handy bekommt die SMS?
    Welke telefoon mogen wij gebruiken?
    Welke telefoon kan ik bellen?
    Welke telefoon is bereikbaar?
    ¿Qué teléfono uso para llamarte?
    ¿Qué teléfono sirve para localizarte?
    ¿Qué teléfono usamos para avisarte?
    ¿Qué teléfono tenemos que marcar?
    ¿Qué teléfono escribimos en el paquete?
    Quel téléphone pouvons-nous utiliser ?
    Quel téléphone permet de vous joindre ?
    Quel téléphone puis-je rappeler ?
    Quel téléphone peut-on appeler ?
    Quale telefono uso per chiamarti?
    Quale telefono serve per raggiungerti?
    Quale telefono possiamo usare?
    Qual telefone posso ligar?
    Qual telefone uso para falar com você?
    Qual telefone tem WhatsApp?`);
  labelsSay('phone', 'phone', `Which phone for the delivery?
    Welches Telefon für den Fahrer?
    Welches Telefon fuer den Fahrer?
    ¿Qué teléfono para el repartidor?
    Quel téléphone pour le livreur ?
    Quale telefono per il corriere?
    Qual telefone para contato?
    Welke telefoon voor de bezorger?
    What phone number can we call you on about your repair?
    Which phone should we call when the repair is done?
    Hangi telefon üzerinden iletişime geçelim?
    Hangi telefonla görüşelim?
    Quel téléphone est joignable en journée ?`);
  // Unless something is to be done with it.
  labelsSay('phone', null, `Which phone are you calling about?
    Which phone can we repair for you?
    Which phone repair do you need?
    What phone should we fix?
    Welches Handy sollen wir reparieren?
    Quale telefono ripariamo?`);
});

test('"type" after the phone or the email that goes on with more words asks to type', () => {
  labelsSay('phone', 'phone', `Phone type digits only
    Phone number type digits only
    Phone no type digits only`);
  labelsSay('email', 'email', `Email type your work email
    Email address type your work email`);
  labelsSay('phone', null, `Phone type
    Phone type and model
    Phone type or model
    Phone type you use
    Phone type (home or work)
    Phone type: home or work
    Phone OS (iOS or Android)
    Phone OS or version
    Phone OS and version
    Phone OS, model and colour
    Phone size (small or large)
    Phone size or model
    Phone size, model and colour
    Staat van uw telefoon`);
});

test('a hint on a line of its own is no part of the question, but a line that goes on is', () => {
  /** The name of the field, its label and what it asks for. @type {[string, string, string|null][]} */
  const rows = [
    ['phone', 'Phone\nType digits only', 'phone'], ['phone', 'Phone\nModel', 'phone'], ['phone', '*\nPhone model', null], ['phone', 'Phone model\nRequired', null],
    ['email', 'Email\nor call our phone line', 'email'], ['phone', 'Phone\nor email us', 'phone'], ['email', 'Email\nor your phone', 'email'],
    ['email', 'Email\nor phone', null], ['email', 'Email address\nor phone number\nRequired', null], ['email', 'E-Mail\noder Telefon', null], ['email', 'E-posta\nveya telefon numarası', null], ['email', 'E-mail\nou téléphone', null],
    ['email', 'E-mail\nou numéro de téléphone', null], ['email', 'Correo\no número de teléfono', null], ['email', 'E-mail\no numero di telefono', null], ['email', 'E-mail\noppure telefono', null], ['email', 'E-mail\nof telefoonnummer', null],
    ['email', 'Email\nOR\nPhone', null], ['email', 'Email or\nphone', null], ['email', 'E-Mail oder\nTelefon', null], ['email', 'E-posta veya\ntelefon', null], ['email', 'E-mail ou\ntéléphone', null], ['email', 'Correo o\nteléfono', null], ['email', 'E-mail oppure\ntelefono', null],
    ['email', 'Contact: email or phone\nWe answer within one day', null], ['email', 'Email /\nPhone', null], ['email', 'Email,\nphone or username', null],
    ['phone', 'Model of\nyour phone', null], ['phone', 'Modelo de\nteléfono', null], ['phone', 'Modelo del\nteléfono', null], ['phone', 'Modello di\ntelefono', null], ['phone', 'Modelo do\ntelefone', null], ['phone', 'Marque du\ntéléphone', null],
    ['phone', 'Marke des\nTelefons', null], ['email', 'Format der\nE-Mail', null],
  ];
  for (const [name, label, kind] of rows) assert.equal(personalPurpose(field(name, { label })), kind, label.replaceAll('\n', ' / '));
});

test('nobody picks an email address, a phone number, a user name or a name from a list', () => {
  namesAskForNothing('email email_frequency email_address adresse_email mail_adresi phone phone_model mobile_menu username course_name nombre_curso job_title page_prefix address_type', LIST);
  assert.equal(personalPurpose(field('category', { ...LIST, id: 'category-mobile', label: 'Category' })), null);
  namesAskFor({
    phone_part: 'phone_country_code mobile_country_code phoneCountry phone[code]',
    name: 'name_title name[prefix] name_suffix salutation_name',
    address: 'address address[state]', postal_code: 'zip', city: 'city city_name', country: 'country billing_country country_name', card_number: 'credit_card_type',
  }, LIST);
});

test('a number field takes no email address, name or place, and a button, a date or a file nothing of the visitor', () => {
  namesAskForNothing('email nombre_personnes name_prefix address_length city_count country_count username', NUMBER);
  namesAskFor({ phone: 'phone mobile', phone_part: 'phone_ext', postal_code: 'zip', card_number: 'card_number' }, NUMBER);
  for (const type of ['checkbox', 'radio', 'date', 'file', 'search']) namesAskForNothing('email phone name zip', { type });
});

test('only an address has several lines: a text area for anything else is a message or a list (rule set 0.3.11)', () => {
  const AREA = { tag: 'textarea', type: 'textarea' };
  namesAskFor({ address: 'address billing_address adres endereco mail_address' }, AREA);
  namesAskForNothing('email email_address e_mail_address email_text email_nachricht phone phone_ext phone_description telefon_ariza name name_title guest_names zip city country card_number username address_type', AREA);
});

test('a country code, an area code and an extension are parts of a phone number', () => {
  namesAskFor({
    phone_part: `phone_country_code phone_area_code area_code_phone country_code_phone phone_country phone_countries phone_area phone_code phone_prefix phone_ext phone_extension extension_telefono telefon_ulke telefon_alan telefon_kod telefon_kodu
      telefon_dahili telefon_vorwahl laendervorwahl_telefon telefon_durchwahl prefijo_telefono codigo_telefono indicatif_telephone prefisso_telefono codice_telefono ddi_telefone ddd_telefone landcode_telefoon mobile_prefix
      mobile_code mobile_ext mobile_country_code phone_number_country_code codigo_de_telefono`,
    // "With" its code, a number is a whole one.
    phone: `phone_with_country_code phone_including_country_code phone_incl_area_code mobile_number_including_country_code telefon_mit_vorwahl telefon_inkl_vorwahl telephone_avec_indicatif telefono_con_prefijo telefone_com_ddd telefoon_met_landcode
      telefon_ile_kodu mobile_with_country_code phone_without_country_code phone_include_area_code telefon_ohne_vorwahl telephone_sans_indicatif telefono_sin_prefijo telefono_senza_prefisso telefone_sem_ddd telefoon_zonder_landcode`,
  });
  labelsSay('phone', 'phone', `Phone number with country code
    Area code and number
    Vorwahl und Nummer
    Vorwahl und Rufnummer
    WhatsApp com DDD
    WhatsApp DDD
    Whatsapp DDD
    DDD - Telefone
    Festnetz inklusive Vorwahl
    Contact no. (include country code)
    Direct line and extension
    Office (ext. if any)
    Prefix
    With country code
    Without country code
    Alan kodu dahil
    Country code included
    Código de área incluido
    Extensión incluida
    Prefisso internazionale incluso
    Indicatif inclus
    Vorwahl inklusive
    Landcode inbegrepen
    Include area code
    Including area code
    Mit Vorwahl
    Ohne Vorwahl
    Avec indicatif
    Sans indicatif
    Con prefijo
    Sin prefijo
    Senza prefisso
    Com DDD
    Sem DDD
    Met landcode
    Zonder landcode
    Alan kodu ile
    Alan kodu olmadan`);
  // And that a field named after a part takes the whole, but nobody types a number into a list.
  labelsSay('ddd_telefone', 'phone', `Telefone (com DDD)
    DDD + Telefone
    DDD & telefone
    DDD e telefone
    Número com DDD
    WhatsApp ou telefone com DDD`);
  // In a path, the part that names the phone counts with what follows it.
  namesAskFor({ phone: 'contrato[telefono][value] contrato[telefono][number]', phone_part: 'contrato[telefono][country]' });
  labelsSay('nombre', 'name', 'Nombre (según pasaporte o DNI)');
  labelsSay('phone_area_code', 'phone', `Phone including area code
    Telefon inklusive Vorwahl
    Telefoon inclusief landcode
    Area code and number
    Alan kodu ve telefon
    Vorwahl und Rufnummer
    Rufnummer mit Vorwahl
    Prefijo y teléfono
    Indicatif et numéro
    Netnummer en telefoonnummer`);
  labelsSay('phone_code', 'phone_part', `Area code
    3-digit area code
    2-digit country code
    Enter your country code
    Enter the area code
    Enter the dial code
    Enter the dialing code
    Enter the dialling code
    Enter the international code
    Ülke kodunuzu girin
    Ülkenizin kodunu girin
    Alan kodunu girin
    Ländercode eingeben
    Laendercode eingeben
    Ingresa el código de tu país
    Introduce el código internacional
    Saisissez le code pays
    Inserisci il codice del paese
    Inserisci il codice internazionale
    Voer de landcode in
    Voer de landencode in
    Phone area code
    Phone`);
  // The name, too, says which code it is.
  labelsSay('phone_country_code', 'phone_part', 'Enter code');
  labelsSay('telefon_ulke_kodu', 'phone_part', 'Kodu girin');
  labelsSay('telefon_vorwahl', 'phone_part', 'Code eingeben');
  assert.equal(personalPurpose(field('phone_country_code', { ...LIST, label: 'Phone number with country code' })), 'phone_part');
  // A label can say it of a field that is named after the whole.
  labelsSay('phone', 'phone_part', `Country Code
    Your country code
    Step 1: Country code
    Area code
    Ext.
    Extension
    Ülke kodu
    Alan kodu
    Vorwahl
    Código de área
    Indicatif
    Prefisso
    DDD`);
  labelsSay('codigo_postal', 'postal_code', 'Código postal');
});

test('a field for either of two things asks for neither, by its name, its id or its label', () => {
  namesAskForNothing('email_or_phone phone_or_email username_or_email zip_or_city email_oder_telefon eposta_veya_telefon correo_o_telefono email_ou_telephone email_oppure_telefono');
  assert.equal(personalPurpose(field(null, { id: 'email_or_phone' })), null);
  assert.equal(fieldKind(field('email_or_phone')), 'email', 'it still takes an email address');
  labelsSay('email', null, `Email address or phone number
    Mobile phone number or email
    Email / Phone
    Email | Phone
    Email, phone or fax
    Phone number, username, or email
    Tel. oder E-Mail
    E-Mail oder Benutzername
    E-Mail-Adresse oder Kundennummer
    E-postanız veya telefonunuz
    E-posta ya da telefon
    E-posta veya müşteri numarası
    E-posta veya üye no
    Correo o su número de teléfono
    Correo o usuario
    Correo o número de cliente
    E-mail ou téléphone
    Identifiant ou e-mail
    Identifiant ou votre adresse e-mail
    E-mail ou numéro client
    E-mail oppure telefono
    E-mail o codice cliente
    E-mail o codice clienti
    E-mail ou código do cliente
    E-mail of telefoon
    E-mail of telefoonnummer
    E-mail of mobiel
    E-mail of gebruikersnaam
    Telefoon of e-mail
    Telefoonnummer of e-mail
    Mobiel of e-mail
    Gebruikersnaam of e-mail
    E-mailadres of klantnummer
    Klantnummer of e-mailadres
    Klantnummer of emailadres
    Email and/or phone
    Email &/or phone
    Correo y/o teléfono
    E-mail e/o telefono
    1. Email or phone
    2 - Email or phone
    (*) Email or phone
    Step 1: Email or phone
    Step 12 (email or phone)
    Naam of e-mailadres
    Naam of emailadres
    Email or WhatsApp
    Email or Skype
    Email or Telegram
    E-Mail bzw. Telefon
    E-Mail od. Telefon
    E-mail of klantnummer
    E-mail of 06-nummer`);
  labelsSay('phone', null, `Question 3: Phone model
    Question 12 (phone model)`);
  labelsSay('phone', 'phone', 'Phone 1');
  // What people log in with: a user name, a number of any kind or a paper of theirs.
  labelsSay('email', null, `Email or username
    Email or user name
    Email or userid
    Email or ID
    Email or booking reference
    Contact (email or phone)
    Login ID (email or mobile)
    Kontakt ( E-Mail oder Telefon )
    Contact [email or phone]
    Contact [email or phone] (we answer within one day)
    Contact: email or phone
    Contacto (correo electrónico o número de teléfono)
    Contacto (número de teléfono o correo electrónico)
    Email or login
    Email or handle
    Email or nickname
    Email or member ID
    E-posta veya kullanıcı adı
    E-Mail oder Nutzername
    E-Mail oder Anmeldename
    Correo o nombre de usuario
    Nom d'utilisateur ou e-mail
    E-mail ou pseudo
    E-mail ou pseudonyme
    Email o nome utente
    E-mailadres of inlognaam
    Email or student number
    Email or loyalty no.
    Email or reservation code
    E-posta veya rezervasyon kodu
    E-mail ou nº de dossier
    E-mail ou nº do pedido
    E-mail ou code client
    E-mail ou code de réservation
    E-Mail oder Kunden-Nr.
    E-Mail oder Kundennr.
    E-Mail oder Vertragsnummer
    E-posta veya sicil numarası
    E-mail ou numéro d'adhérent
    E-mail ou n° client
    E-posta veya T.C. Kimlik No
    Correo o DNI
    Correo o NIF
    Correo o RUT
    Correo o cédula
    Correo o documento
    E-mail ou CPF
    E-mail, CPF ou CNPJ
    E-mail ou CNPJ
    E-mail ou matrícula
    Email o codice fiscale
    Email o partita IVA`);
  labelsSay('phone', null, `Phone or ID
    Phone or customer number
    Phone or client no
    Phone number or member number
    Phone or membership number
    Phone or account number
    Phone or card number
    Telefon veya müşteri no
    Telefon veya üye numarası
    Telefon veya T.C. Kimlik No
    Telefon oder Kundennummer
    Telefon oder Mitgliedsnummer
    Telefoon of klantnummer
    Telefoon of lidnummer
    Téléphone ou numéro client
    Téléphone ou nº client
    Téléphone ou code client
    Teléfono o código de cliente
    Telefono o codice cliente
    Telefono o codice clienti
    Teléfono o número de socio
    Telefone ou código do cliente
    Telefone para contato ou e-mail
    Telefon für Kontakt oder E-Mail
    Telefon für Rückfragen oder E-Mail
    Telefon fuer Rueckfragen oder E-Mail
    Für Rückfragen: E-Mail oder Telefon`);
  labelsSay('name', null, 'Name or email');
  labelsSay('phone', null, `Telefoon of e-mailadres
    Telefoon of emailadres`);
  labelsSay('zip', null, `Postcode of plaats
    State or ZIP
    Address or postcode`);
  labelsSay('plz', null, `PLZ oder Ort
    PLZ / Ort`);
  labelsSay('codigo_postal', null, `Código postal o población
    Código postal o localidad`);
  labelsSay('code_postal', null, 'Code postal ou commune');
  labelsSay('postcode', null, 'Postcode of woonplaats');
  labelsSay('city', null, `City / State
    City or province
    City or county
    City or country`);
  // A single word that names no kind stands for one more thing of the list; a bracket can go on with "or".
  labelsSay('phone', null, `Phone, WhatsApp or email
    Phone, fax or email`);
  labelsSay('zip', null, 'City, state or ZIP');
  labelsSay('email', null, `Email (or phone)
    E-Mail (oder Telefon)
    E-posta (veya telefon)
    E-mail (ou téléphone)
    Correo (o teléfono)
    E-mail (oppure telefono)
    E-mail (of telefoonnummer)`);
});

test('an "or" between who somebody is and where, or with more to say of one thing, leaves a field found (rule set 0.3.11)', () => {
  labelsSay('phone', 'phone', `Phone number with or without country code
    Phone w/ country code
    Mobile/WhatsApp number with country code
    Teléfono con o sin código de país
    Téléphone avec ou sans indicatif du pays
    Telefone com o código do país
    Phone (or WhatsApp)
    Phone or fax number
    Telefon oder Faxnummer
    Phone or WhatsApp number`);
  labelsSay('city', 'city', 'City or town name');
  labelsSay('country', 'country', 'Country or region name');
  labelsSay('address', 'address', `Address or building name
    House name or street address
    House name or number
    Street name / Number
    Street address, P.O. box, company name, c/o
    Street address, P.O. Box, city
    Address c/o, city
    Street address, city, ZIP`);
  labelsSay('name', 'name', `Name on passport or ID
    First name or nickname`);
  labelsSay('cc_name', 'name', 'Name on debit or credit card');
  labelsSay('username', 'username', `Username / Login
    Nom d'utilisateur / Username
    User name / Nom d'utilisateur
    Nome utente / Username
    Nombre de usuario / Username
    Username / ID
    Username or user ID
    Kullanıcı adı veya ID`);
  labelsSay('phone', 'phone', `Phone (mobile or landline)
    Phone: mobile or landline
    Phone (type mobile or landline, digits only)
    Phone (time to call: mornings or evenings)
    Phone (delivery or we send an email)`);
  labelsSay('email', 'email', `Email (no username or phone number, we write to it)
    Email (or leave it empty)
    Email, or leave it empty, and we phone you
    Email or two, no spam
    E-mail pessoal ou no trabalho
    E-mail para receber o código
    E-mail où recevoir le code
    E-MAIL OÙ RECEVOIR LE CODE`);
});

test('an "or" within one kind, before something unknown, far from both or after another word for one leaves a field found', () => {
  labelsSay('email', 'email', `Email or email alias
    Email or you miss out on phone offers
    Email (never your address or phone)
    Enter your email address to receive news or a phone call
    Enter your email for updates by mail or phone
    Email for news or a promo code
    E-Mail für Rechnung oder Login
    Enter your email for our newsletter or phone us
    Email or leave it empty and we call your phone
    Email, never shown to others`);
  labelsSay('phone', 'phone', `Phone / Mobile
    Phone for text or email alerts
    Telefon für SMS oder E-Mail-Benachrichtigungen
    Mobile or landline
    Phone/Fax
    Telefoon of mobiel`);
  labelsSay('zip', 'postal_code', `ZIP / Postal code
    Postcode of your address`);
  labelsSay('country', 'country', 'Country / Region');
  labelsSay('name', 'name', 'Customer or company name');
  assert.equal(takesEither(field('name_of_city')), false, 'the English "of" is not the Dutch one');
});

test('an id is read when the name says nothing', () => {
  assert.equal(nameWords(field('customer[eMail]', { id: 'Straße-2' })), ' customer e mail strasse 2 ');
  /** @type {[string, string, string|undefined, string|null][]} */
  const rows = [
    ['field_3', 'email', undefined, 'email'],
    ['email', 'email-type-1', undefined, 'email'],
    ['phone_model', 'phone', undefined, null],
    ['frequency', 'email-frequency', undefined, null],
    ['contact', 'contact-phone', undefined, 'phone'],
    ['customer_mobile', 'email', undefined, 'phone'],
  ];
  for (const [name, id, label, kind] of rows) assert.equal(personalPurpose(field(name, { id, label })), kind, `name ${name}, id ${id}`);
});

test('a word that also names the narrow layout is a phone as the whole id, before its number or a part of it, or with a label that says phone', () => {
  /** @type {[string, string|null, string|undefined, string|null][]} */
  const rows = [
    ['q', 'q-mobile', 'Search', null],
    ['filter.v.price.gte', 'Mobile-Filter-Price-GTE', 'From', null],
    ['x', 'cell-3-mobile', undefined, null],
    ['zip', 'zip-mobile', undefined, 'postal_code'],
    ['entry.1', 'mobile', undefined, 'phone'],
    ['entry.1', 'mobile_number', undefined, 'phone'],
    ['entry.1', 'mobile_no', undefined, 'phone'],
    ['entry.1', 'mobil-nr', undefined, 'phone'],
    ['entry.1', 'mobiel_nummer', undefined, 'phone'],
    ['entry.1', 'mobil_numara', undefined, 'phone'],
    ['entry.1', 'mobile_country_code', undefined, 'phone_part'],
    ['entry.1', 'mobile_code', undefined, 'phone_part'],
    ['entry.1', 'mobile_prefix', undefined, 'phone_part'],
    ['entry.1', 'mobile_ext', undefined, 'phone_part'],
    ['contact', 'contact-mobile', 'Mobile number', 'phone'],
    ['contact', 'contact-mobil', 'Telefonunuz', 'phone'],
    // In a name it is one as well when nothing else in it says a kind, and beside another kind by the same signs.
    ['customer_mobile', null, undefined, 'phone'],
    ['zip-mobile', null, 'ZIP', 'postal_code'],
    ['mobile_zip_code', null, undefined, 'postal_code'],
    ['name_mobile', null, 'Name', 'name'],
    ['contact_name_mobile', null, 'Mobile', 'phone'],
    ['shipping_address[mobile]', null, 'Mobile number', 'phone'],
    ['adresse[portable]', null, 'Téléphone portable', 'phone'],
    ['adres[mobil]', null, 'Cep telefonu', 'phone'],
    ['Address.MobileNo', null, undefined, 'phone'],
  ];
  for (const [name, id, label, kind] of rows) assert.equal(personalPurpose(field(name, { id, label })), kind, `name ${name}, id ${id}`);
});

test('words that make a field something else count anywhere in a name or an id', () => {
  namesAskForNothing('domain_name file_name filename_email product_name search_phone coupon_email promo_email voucher_email gift_email discount_email captcha_name subject_email message_name comment_name email_comments');
  assert.equal(personalPurpose(field('phone', { id: 'search-phone' })), null);
});

test('the type of an input says what it asks for before any word does', () => {
  assert.equal(personalPurpose(field('phone_model', { type: 'tel' })), 'phone');
  assert.equal(personalPurpose(field('email_or_phone', { type: 'email' })), 'email');
  assert.equal(personalPurpose(field('x', { type: 'password' })), 'password');
  assert.equal(personalPurpose(field('username', { type: 'email' })), 'email');
  assert.equal(personalPurpose(field('phone_model')), null);
  assert.deepEqual([fieldKind(field('email', { type: 'email' })), fieldKind(field('phone', { type: 'tel' })), fieldKind(field('email_password', { type: 'password' }))], ['email', 'phone', null]);
  assert.equal(personalPurpose(field('email', { type: 'url' })), 'email');
  assert.equal(personalPurpose(field('country', LIST)), 'country');
});
