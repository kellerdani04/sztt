@class
abstract Ügyvitel
  -azonosító: String
  +kapcsolat(): boolean
  +kapacitás(): int
  +kereslet(): int
  +foglalás(): boolean
  +időpont(): String
abstract Pszichológus
  -név: String
  -email: String
  -telefonszám: String
  -szakterület: String
  -id: String
  +terület(): String
  +időpont(): String
  +aktív(): boolean
  +idősávokatLétrehoz(): Idősáv
  +inaktivál(): void
  +kapcsolódikFoglaláshoz(Foglalás): void
  +kapcsolódikVárólistához(VárólistaBejegyzés): void
  +idősávok(): Idősáv
abstract Szakterület
  -név: String
  -leírás: String
  Pszichológia
  Pszichoszomatika
  Szociálpszichológia
  +időpont(): String
  +adjaHozzá(): void
  +listázza(): void
  +módosítja(): void
  +aktív(): boolean
  +idősávok(): List
  +foglalások(): List
abstract SzabadIdősáv
  -időpont: String
  +foglalás(): boolean
abstract Foglalás
  -időpont: String
  -id: String
  -kliens: Kliens
  -idősáv: Idősáv
  -státusz: Státusz
  -pszichológus: Pszichológus
  -szakterület: Szakterület
  -kezdőDátum: Date
  -záróDátum: Date
  +állapot(): String
  +kapcsolat(): boolean
  +kapacitás(): int
  +kereslet(): int
  +foglalás(): boolean
  +lemond(): void
  +megkeresiVárólistát(): VárólistaBejegyzés
  +lehetőség(): boolean
  +lezár(): void
  +lemondás(): void
abstract Kliens
  -név: String
  -id: String
  +időpont(): String
  +foglalás(): boolean
  +kapacitás(): int
  +kereslet(): int
  +keresiFoglalást(Pszichológus, Dátum): Foglalás
  +keresiVárólistát(Pszichológus, Dátum, Dátum): VárólistaBejegyzés
  +törölVárólistát(): void
  +kapcsolódikFoglaláshoz(Foglalás): void
  +kapcsolódikVárólistához(VárólistaBejegyzés): void
  +foglalásai(): Foglalás
  +várólistásBejegyzései(): VárólistaBejegyzés
abstract JSONAdat
  +betöltés(): void
  +ellenőrzés(): boolean
  +alapvetőSzabályok(): boolean
  +kapacitás(): int
  +kereslet(): int
  +foglalás(): boolean
abstract Szerepkör
  -név: String
  +felhasználó(): String
  +művelet(): void
Adminisztrátor
  +felvétel(): Pszichológus
  +módosítás(): void
  +szakterületBeállítás(): Szakterület
  +inaktiválás(): void
abstract Idősáv
  -kezdésiIdőpont: String
  -időtartam: int
  -típus: String
  -ár: float
  -id: String
  -pszichológus: Pszichológus
  -szakterület: Szakterület
  -kezdőDátum: Date
  -záróDátum: Date
  +aktív(): boolean
  +időintervallumÁtfedi(): boolean
  +kereshető(): boolean
  +foglalható(): boolean
  +lemondható(): boolean
  +szabad(): boolean
  +foglalás(): Foglalás
interface IFoglalható
  +foglal(): Foglalás
interface ILevendhető
  +lemond(): void
enum Státusz
  Aktív
  Foglalt
  Megrendelt
  Cancelled
abstract Dátum
  +kezdőNap(): Dátum
  +záróNap(): Dátum
  +tartalom(): String
abstract VárólistaBejegyzés
  -id: String
  -kliens: Kliens
  -pszichológus: Pszichológus
  -időintervallum: Dátum
  -idősáv: Idősáv
  +jelentkezik(): void
  +töröl(): void
  +lehetőség(): boolean
  +lezár(): void
  +hibaÜzenet(): String
abstract Időszak
  -kezdőDátum: Date
  -záróDátum: Date
  +kihasználtság(): double
  +legkeresettebbSzakterületek(): List
  +rendelések(): List
  +bejegyzések(): List
Rendelés
  -idősáv: Idősáv
  -pszichológus: Pszichológus
  -szakterület: Szakterület
  -kezdőDátum: Date
  -záróDátum: Date
  +statisztika(): double
Pszichológus -> Ügyvitel
Szakterület -> Ügyvitel
SzabadIdősáv -> Ügyvitel
Foglalás -> Ügyvitel
Kliens -> Ügyvitel
JSONAdat ..> Ügyvitel
JSONAdat ..> Pszichológus
JSONAdat ..> Szakterület
JSONAdat ..> SzabadIdősáv
JSONAdat ..> Foglalás
JSONAdat ..> Kliens
JSONAdat [1] - [1] Ügyvitel : adatok
JSONAdat [1] - [1] Pszichológus : pszichológusok
Kliens -> Szerepkör
Pszichológus -> Szerepkör
Adminisztrátor -> Szerepkör
Adminisztrátor -> Szakterület
Kliens - Szakterület : jelentkezés
Pszichológus - Szakterület : kezelés
Adminisztrátor - Szakterület : menedzselés
Pszichológus -> Szakterület
Pszichológus -> Idősáv
Adminisztrátor -> Pszichológus
Idősáv ..> Szakterület
Pszichológus [1] *- [0..*] Idősáv : idősávok
Pszichológus [1] *- [0..*] Szakterület : szakterületek
Idősáv [1] - [1] Szakterület : szakterület
Idősáv [1] - [1] Pszichológus : pszichológus
Idősáv [1] - [1] Idősáv : átfedi
Kliens -> Idősáv
Szakterület -> Idősáv
Idősáv ..|> IFoglalható
Idősáv ..|> ILevendhető
Idősáv ..> Státusz
Kliens ..> Foglalás
Foglalás ..> Idősáv
Foglalás ..> Kliens
Foglalás ..> Státusz
Idősáv [1] - [0..*] Foglalás : foglalások
Kliens [1] - [0..*] Foglalás : foglalásai
Foglalás -> Pszichológus
Foglalás -> Dátum
Kliens -> Pszichológus
Kliens -> Dátum
Kliens -> VárólistaBejegyzés
Pszichológus -> VárólistaBejegyzés
VárólistaBejegyzés [1] - [1] Kliens : kliens
VárólistaBejegyzés [1] - [1] Pszichológus : pszichológus
VárólistaBejegyzés [1] - [1] Dátum : időintervallum
VárólistaBejegyzés ..> Dátum
VárólistaBejegyzés ..> Pszichológus
VárólistaBejegyzés ..> Kliens
Foglalás ..> Pszichológus
Foglalás -> VárólistaBejegyzés
Pszichológus - Foglalás : látja
VárólistaBejegyzés ..> Idősáv
Foglalás ..> VárólistaBejegyzés
