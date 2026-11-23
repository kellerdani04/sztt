"""Kezzel irt ertekelo keszlet (NEM tanitasra!). Kimenet: handtests.jsonl"""
import json
import umlfmt

T = []


def add(lang, desc, target):
    umlfmt.parse(target)  # ervenyes legyen
    T.append({"lang": lang, "description": desc, "target": target.strip() + "\n"})


# ----------------------------------------------------------- osztaly (HU)
add("hu", "A könyvtárban könyveket és olvasókat tartunk nyilván. A könyvnek van címe, szerzője és ISBN száma. "
          "Az olvasónak van neve és olvasójegy száma. Az olvasó kölcsönöz könyvet.",
    """@class
Könyv
  cím: String
  szerző: String
  isbn: String
Olvasó
  név: String
  olvasójegySzám: String
Olvasó - Könyv : kölcsönöz""")
add("hu", "Egy webshopban a Termék és a Kosár a fő elem. A termékhez tartozik név, ár és raktárkészlet. "
          "A kosárba több terméket lehet tenni. A Vásárló rendelést ad le, a Rendelés tartalmazza a kosarat. "
          "A VIP vásárló egy vásárló, extra kedvezménnyel.",
    """@class
Termék
  név: String
  ár: int
  raktárkészlet: int
Kosár
Vásárló
Rendelés
VipVásárló
  kedvezmény: int
VipVásárló -> Vásárló
Kosár - Termék : tartalmaz
Vásárló - Rendelés : lead
Rendelés - Kosár : tartalmaz""")
add("hu", "Az állatkertben az Állat az őscsalád: van neve és fajtája. Az Oroszlán és a Zsiráf is állat. "
          "Az Állatgondozó gondoz állatot, és meg tudja etetni (etet).",
    """@class
Állat
  név: String
  fajta: String
Oroszlán
Zsiráf
Állatgondozó
  +etet(): void
Oroszlán -> Állat
Zsiráf -> Állat
Állatgondozó - Állat : gondoz""")
# ----------------------------------------------------------- osztaly (EN)
add("en", "A school system has Students and Teachers. A student has a name and a grade level. "
          "A teacher has a name and a subject. Both are people. A teacher teaches many students.",
    """@class
Person
  name: String
Student
  gradeLevel: int
Teacher
  subject: String
Student -> Person
Teacher -> Person
Teacher - Student : teaches""")
add("en", "The bank keeps Accounts. An account has a number and a balance and can deposit and withdraw money. "
          "A SavingsAccount is an account with an interest rate. A Customer owns accounts.",
    """@class
Account
  number: String
  balance: int
  +deposit(): void
  +withdraw(): void
SavingsAccount
  interestRate: int
Customer
  name: String
SavingsAccount -> Account
Customer - Account : owns""")
add("en", "In the hotel system a Guest books a Room. A room has a number and a price per night. "
          "A Booking has a start date and an end date and links the guest to the room.",
    """@class
Guest
  name: String
Room
  number: int
  pricePerNight: int
Booking
  startDate: String
  endDate: String
Guest - Booking : books
Booking - Room : reserves""")
# -------------------------------------------------------- use case (HU)
add("hu", "A diák be tud jelentkezni, meg tudja nézni az órarendet és le tud iratkozni egy kurzusról. "
          "A tanár be tud jelentkezni, és jegyet tud beírni.",
    """@usecase
actor: Diák
actor: Tanár
usecase: Bejelentkezés
usecase: ÓrarendMegtekintése
usecase: KurzusLeiratkozás
usecase: JegyBeírás
Diák - Bejelentkezés
Diák - ÓrarendMegtekintése
Diák - KurzusLeiratkozás
Tanár - Bejelentkezés
Tanár - JegyBeírás""")
add("hu", "Az ATM-nél az ügyfél pénzt tud felvenni és egyenleget tud lekérdezni. A bankfiók dolgozója pénzt tud feltölteni az automatába.",
    """@usecase
actor: Ügyfél
actor: BankfiókDolgozó
usecase: PénzFelvétel
usecase: EgyenlegLekérdezés
usecase: AutomataFeltöltés
Ügyfél - PénzFelvétel
Ügyfél - EgyenlegLekérdezés
BankfiókDolgozó - AutomataFeltöltés""")
add("hu", "Egy pizzéria rendelési rendszerében a vendég rendelni tud pizzát és fizetni tud. A futár ki tudja szállítani a rendelést.",
    """@usecase
actor: Vendég
actor: Futár
usecase: PizzaRendelés
usecase: Fizetés
usecase: Kiszállítás
Vendég - PizzaRendelés
Vendég - Fizetés
Futár - Kiszállítás""")
# -------------------------------------------------------- use case (EN)
add("en", "The customer can search products, add them to the cart and pay. The admin can add new products and see the orders.",
    """@usecase
actor: Customer
actor: Admin
usecase: SearchProducts
usecase: AddToCart
usecase: Pay
usecase: AddProduct
usecase: ViewOrders
Customer - SearchProducts
Customer - AddToCart
Customer - Pay
Admin - AddProduct
Admin - ViewOrders""")
add("en", "In the library app a member can borrow a book and return a book. The librarian can register new members and can also borrow books for members.",
    """@usecase
actor: Member
actor: Librarian
usecase: BorrowBook
usecase: ReturnBook
usecase: RegisterMember
Member - BorrowBook
Member - ReturnBook
Librarian - RegisterMember
Librarian - BorrowBook""")
add("en", "A doctor can view patient records and prescribe medicine. A patient can book an appointment and view their prescriptions.",
    """@usecase
actor: Doctor
actor: Patient
usecase: ViewRecords
usecase: PrescribeMedicine
usecase: BookAppointment
usecase: ViewPrescriptions
Doctor - ViewRecords
Doctor - PrescribeMedicine
Patient - BookAppointment
Patient - ViewPrescriptions""")
# ------------------------------------------------------------ allapot (HU)
add("hu", "Egy csomag először Feladva állapotban van. Ha felveszi a futár, akkor Szállítás alatt állapotba kerül. "
          "Ha kézbesítik, akkor Kézbesítve állapotba kerül.",
    """@state
state: Feladva
state: SzállításAlatt
state: Kézbesítve
[*] -> Feladva
Feladva -> SzállításAlatt : felveszi a futár
SzállításAlatt -> Kézbesítve : kézbesítik
Kézbesítve -> [*]""")
add("hu", "A lámpa Piros állapotból indul. Ha letelt az idő, akkor Zöld állapotba kerül, onnan Sárga állapotba, majd vissza Piros állapotba.",
    """@state
state: Piros
state: Zöld
state: Sárga
[*] -> Piros
Piros -> Zöld : letelt az idő
Zöld -> Sárga : letelt az idő
Sárga -> Piros : letelt az idő""")
add("hu", "Egy rendelés Új állapotban kezdődik. Ha kifizetik, akkor Fizetve állapotba lép, onnan Teljesítve állapotba, ha kiszállították. "
          "Az Új rendelés Törölve állapotba kerülhet, ha a vevő lemondja.",
    """@state
state: Új
state: Fizetve
state: Teljesítve
state: Törölve
[*] -> Új
Új -> Fizetve : kifizetik
Fizetve -> Teljesítve : kiszállították
Új -> Törölve : a vevő lemondja
Teljesítve -> [*]""")
# ------------------------------------------------------------ allapot (EN)
add("en", "A door starts Closed. When someone opens it, it goes to Open. When someone closes it, it goes back to Closed. "
          "A closed door can be locked and then it is Locked. Unlocking brings it back to Closed.",
    """@state
state: Closed
state: Open
state: Locked
[*] -> Closed
Closed -> Open : open
Open -> Closed : close
Closed -> Locked : lock
Locked -> Closed : unlock""")
add("en", "A support ticket is New at first. When an agent picks it up it becomes InProgress. "
          "When the problem is solved it becomes Resolved, and when the customer confirms it becomes Closed.",
    """@state
state: New
state: InProgress
state: Resolved
state: Closed
[*] -> New
New -> InProgress : agent picks it up
InProgress -> Resolved : problem is solved
Resolved -> Closed : customer confirms
Closed -> [*]""")
add("en", "A music player is Stopped initially. Pressing play makes it Playing. Pressing pause moves it to Paused, "
          "and pressing play again resumes Playing. Pressing stop from Playing or Paused returns to Stopped.",
    """@state
state: Stopped
state: Playing
state: Paused
[*] -> Stopped
Stopped -> Playing : play
Playing -> Paused : pause
Paused -> Playing : play
Playing -> Stopped : stop
Paused -> Stopped : stop""")

# ----------------------------------------------------------- szekvencia
add("hu", "Az ügyfél először megadja a PIN-kódját az automatának. Az automata ellenőrizteti a kódot a Bankkal, "
          "a Bank visszaigazolja. Ezután az ügyfél kér egy összeget, az automata lekérdezi az egyenleget a Banktól, "
          "majd kiadja a pénzt az ügyfélnek.",
    """@sequence
participant: Ügyfél
participant: Automata
participant: Bank
Ügyfél -> Automata : pinMegadás
Automata -> Bank : kódEllenőrzés
Bank -> Automata : visszaigazolás
Ügyfél -> Automata : összegKérés
Automata -> Bank : egyenlegLekérdezés
Automata -> Ügyfél : pénzKiadás""")
add("hu", "A hallgató beküldi a beadandót a Rendszerbe. A Rendszer továbbítja az Oktatónak, az Oktató pontozza, "
          "és visszaküldi az értékelést a Rendszernek, ami végül értesíti a hallgatót.",
    """@sequence
participant: Hallgató
participant: Rendszer
participant: Oktató
Hallgató -> Rendszer : beadandóBeküldés
Rendszer -> Oktató : továbbítás
Oktató -> Rendszer : értékelés
Rendszer -> Hallgató : értesítés""")
add("hu", "A vendég rendel a pincértől, a pincér leadja a rendelést a konyhának. Amikor a konyha elkészült, "
          "szól a pincérnek, a pincér kihozza az ételt a vendégnek, majd a vendég fizet a pincérnek.",
    """@sequence
participant: Vendég
participant: Pincér
participant: Konyha
Vendég -> Pincér : rendelés
Pincér -> Konyha : rendelésLeadás
Konyha -> Pincér : elkészült
Pincér -> Vendég : ételKivitel
Vendég -> Pincér : fizetés""")
add("en", "The user logs in through the web app. The web app asks the auth server to verify the credentials, "
          "and the auth server answers with a token. Then the web app loads the profile from the database and shows it to the user.",
    """@sequence
participant: User
participant: WebApp
participant: AuthServer
participant: Database
User -> WebApp : login
WebApp -> AuthServer : verifyCredentials
AuthServer -> WebApp : token
WebApp -> Database : loadProfile
WebApp -> User : showProfile""")
add("en", "A customer sends an order to the shop. The shop asks the warehouse whether the item is in stock, "
          "the warehouse replies, and then the shop sends a confirmation to the customer.",
    """@sequence
participant: Customer
participant: Shop
participant: Warehouse
Customer -> Shop : sendOrder
Shop -> Warehouse : checkStock
Warehouse -> Shop : stockReply
Shop -> Customer : confirmation""")
add("en", "The client requests a page from the server. The server first checks the cache. If the page is not cached, "
          "the server asks the database and stores the result in the cache; finally the server returns the page to the client.",
    """@sequence
participant: Client
participant: Server
participant: Cache
participant: Database
Client -> Server : requestPage
Server -> Cache : lookup
Server -> Database : query
Server -> Cache : store
Server -> Client : returnPage""")
# ------------------------------------------------------------ aktivitas
add("hu", "A folyamat a rendelés fogadásával indul. Ezután ellenőrizzük, hogy van-e raktáron a termék. Ha van, "
          "csomagoljuk és szállítjuk, ha nincs, értesítjük a vevőt. Mindkét ág után a folyamat véget ér.",
    """@activity
action: RendelésFogadás
decision: VanRaktáron
action: Csomagolás
action: Szállítás
action: VevőÉrtesítés
[*] -> RendelésFogadás
RendelésFogadás -> VanRaktáron
VanRaktáron -> Csomagolás : igen
Csomagolás -> Szállítás
VanRaktáron -> VevőÉrtesítés : nem
Szállítás -> [*]
VevőÉrtesítés -> [*]""")
add("hu", "A jelentkező kitölti az űrlapot, majd az ügyintéző ellenőrzi. Ha hiányos, visszaküldi javításra, "
          "és a jelentkező újra kitölti. Ha rendben van, az ügyintéző elfogadja a kérelmet.",
    """@activity
action: ŰrlapKitöltés
action: Ellenőrzés
decision: Hiányos
action: Elfogadás
[*] -> ŰrlapKitöltés
ŰrlapKitöltés -> Ellenőrzés
Ellenőrzés -> Hiányos
Hiányos -> ŰrlapKitöltés : igen
Hiányos -> Elfogadás : nem
Elfogadás -> [*]""")
add("hu", "Az autó átvétele után egyszerre kezdődik a motor és a fékek ellenőrzése. Amikor mindkettő kész, "
          "elkészül a jelentés, és a folyamat véget ér.",
    """@activity
action: Átvétel
fork: Párhuzamos
action: MotorEllenőrzés
action: FékEllenőrzés
join: Összefutás
action: Jelentés
[*] -> Átvétel
Átvétel -> Párhuzamos
Párhuzamos -> MotorEllenőrzés
Párhuzamos -> FékEllenőrzés
MotorEllenőrzés -> Összefutás
FékEllenőrzés -> Összefutás
Összefutás -> Jelentés
Jelentés -> [*]""")
add("en", "The process starts when a support ticket is received. An agent reviews the ticket. If it is urgent, "
          "the agent escalates it; otherwise the agent answers it directly. After either step the ticket is closed.",
    """@activity
action: ReceiveTicket
action: ReviewTicket
decision: IsUrgent
action: Escalate
action: AnswerDirectly
action: CloseTicket
[*] -> ReceiveTicket
ReceiveTicket -> ReviewTicket
ReviewTicket -> IsUrgent
IsUrgent -> Escalate : yes
IsUrgent -> AnswerDirectly : no
Escalate -> CloseTicket
AnswerDirectly -> CloseTicket
CloseTicket -> [*]""")
add("en", "After the order is paid, the warehouse packs the items while, at the same time, the billing department "
          "prints the invoice. When both are finished, the parcel is shipped.",
    """@activity
action: PayOrder
fork: Split
action: PackItems
action: PrintInvoice
join: Merge
action: ShipParcel
[*] -> PayOrder
PayOrder -> Split
Split -> PackItems
Split -> PrintInvoice
PackItems -> Merge
PrintInvoice -> Merge
Merge -> ShipParcel
ShipParcel -> [*]""")
add("en", "A user submits a password. The system checks it. If the password is wrong, an error is shown and the user "
          "tries again. If it is right, the user is logged in and the process ends.",
    """@activity
action: SubmitPassword
action: CheckPassword
decision: IsCorrect
action: ShowError
action: LogIn
[*] -> SubmitPassword
SubmitPassword -> CheckPassword
CheckPassword -> IsCorrect
IsCorrect -> ShowError : no
ShowError -> SubmitPassword
IsCorrect -> LogIn : yes
LogIn -> [*]""")

if __name__ == "__main__":
    with open("handtests.jsonl", "w", encoding="utf-8") as f:
        for t in T:
            f.write(json.dumps(t, ensure_ascii=False) + "\n")
    print(len(T), "pelda, mind ervenyes formatum")
