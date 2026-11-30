@class
abstract Ügyvitel
  -azonosító: String
  +kapcsolat(): boolean
  +listázás(): void
abstract Autó
  -rendszám: String
  -márka: String
  -típus: String
  -évjárat: int
  -napidíj: double
  -kilométeróra: int
  -szín: String
  +szabad(): boolean
  +kiad(): void
  +visszavesz(): void
  +szervizbeKüld(): void
  +díjatSzámol(Dátum, Dátum): double
  +kilométertRögzít(int): void
  +kapcsolódikBérléshez(Bérlés): void
  +kapcsolódikTelephelyhez(Telephely): void
  +állapot(): String
  +selejtez(): void
Személyautó
  -ülések: int
  +csomagtér(): int
Kisteherautó
  -teherbírás: int
  +rakodóTér(): double
abstract Bérlő
  -név: String
  -telefonszám: String
  -jogosítványszám: String
  +bérel(Autó): Bérlés
  +lemond(): void
  +bérlései(): Bérlés
abstract Bérlés
  -kezdet: Date
  -vég: Date
  -autó: Autó
  -bérlő: Bérlő
  -státusz: BérlésStátusz
  -kaució: double
  -végösszeg: double
  +meghosszabbít(): void
  +lezár(): void
  +lemond(): void
  +késésiDíj(): double
  +számláz(): Számla
  +állapot(): String
  +kauciótVisszaad(): void
  +túllépés(): int
  +ellenőriz(): boolean
  +módosít(): void
Telephely
  -cím: String
  -férőhely: int
  +autókatListáz(): List
Ügyintéző
  -név: String
  +átad(Autó): void
  +átvesz(Autó): void
Számla
  -sorszám: String
  -összeg: double
  +kiállít(): void
Szerviz
  -név: String
  +javít(Autó): void
Biztosítás
  -kötvényszám: String
  -önrész: double
  +érvényes(): boolean
Kárjegyzőkönyv
  -leírás: String
  -dátum: Date
  +rögzít(): void
enum BérlésStátusz
  Foglalt
  Kiadva
  Lezárt
interface IBérelhető
  +bérel(): Bérlés
abstract JSONAdat
  +betöltés(): void
  +ellenőrzés(): boolean
abstract Szerepkör
  -név: String
  +művelet(): void
abstract Dátum
  +kezdőNap(): Dátum
  +záróNap(): Dátum
Autó -> Ügyvitel
Bérlő -> Ügyvitel
Bérlés -> Ügyvitel
Telephely -> Ügyvitel
Személyautó -> Autó
Kisteherautó -> Autó
JSONAdat ..> Ügyvitel
JSONAdat ..> Autó
JSONAdat ..> Bérlő
JSONAdat ..> Bérlés
JSONAdat [1] - [1] Autó : autók
Bérlő -> Szerepkör
Ügyintéző -> Szerepkör
Bérlő -> Bérlés
Bérlés -> Autó
Bérlés -> Dátum
Autó ..|> IBérelhető
Telephely [1] o- [0..*] Autó : autók
Bérlő [1] - [0..*] Bérlés : bérlései
Autó [1] - [0..*] Bérlés : bérlések
Bérlés [1] - [1] Autó : autó
Bérlés [1] - [1] Bérlő : bérlő
Autó [1] - [1] Autó : helyettesíti
Bérlés [1] *- [1] Számla : számla
Ügyintéző - Bérlés : kezeli
Telephely [1] o- [1..*] Ügyintéző : dolgozók
Szerviz - Autó : javítja
Autó [1] *- [1] Biztosítás : biztosítás
Bérlés [1] *- [0..*] Kárjegyzőkönyv : károk
Bérlés ..> BérlésStátusz
Bérlés ..> Autó
Bérlés ..> Bérlő
Bérlő ..> Bérlés
Bérlés ..> Dátum
Autó ..> Bérlés
Autó ..> Telephely
