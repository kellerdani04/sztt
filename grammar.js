'use strict';
// GBNF-nyelvtanok a helyi (finomhangolt) UML-modellhez: a kimenet szerkezetet es meretet korlatozzak
// (osztalyonkent legfeljebb 6 attributum + 6 muvelet, legfeljebb 14 osztaly stb.), igy a kis modell nem tud
// vegtelen ismetlodo ciklusba esni, es a kapcsolatsorokig mindig eljut. Csak a "uml" szolgaltatonal hasznaljuk.

const COMMON = String.raw`
name ::= [a-zA-ZÀ-ÖØ-öø-ſ] [a-zA-Z0-9_À-ÖØ-öø-ſ]{0,40}
node ::= "[*]" | name
label ::= [^\n]{1,60}
mult ::= [0-9*.]{1,5}
`;

const CLASS = String.raw`
classdoc ::= "@class\n" cls{1,10} rel{0,14}
cls ::= kw? name "\n" member{0,6}
kw ::= "abstract " | "interface " | "enum "
member ::= "  " vis? name ( ": " tname | "(" params ")" ( ": " tname )? )? "\n"
vis ::= [+#~-]
tname ::= name ( "<" name ">" )? ( "[]" )?
params ::= [^()\n]{0,40}
rel ::= name ( " [" mult "]" )? " " relop " " ( "[" mult "] " )? name ( " : " label )? "\n"
relop ::= "->" | "..|>" | "..>" | "-" | "o-" | "*-"
`;

const USECASE = String.raw`
usedoc ::= "@usecase\n" ( actorl | ucl ){1,30} ulink{0,40}
actorl ::= "actor: " name "\n"
ucl ::= "usecase: " name "\n"
ulink ::= name " - " name "\n" | name " ..> " name " : " ( "include" | "extend" ) "\n" | name " -> " name "\n"
`;

const STATE = String.raw`
statedoc ::= "@state\n" ( "state: " name "\n" ){1,20} trans{1,40}
trans ::= node " -> " node ( " : " label )? "\n"
`;

const SEQUENCE = String.raw`
seqdoc ::= "@sequence\n" ( "participant: " name "\n" ){2,12} msg{1,40}
msg ::= name " " ( "->" | "-->" | "->>" ) " " name " : " label "\n"
`;

const ACTIVITY = String.raw`
actdoc ::= "@activity\n" ( anode ){1,30} flow{1,50}
anode ::= ( "action: " | "decision: " | "fork: " | "join: " ) name "\n"
flow ::= node " -> " node ( " : " label )? "\n"
`;

const BY_KIND = { class: ['classdoc', CLASS], usecase: ['usedoc', USECASE], state: ['statedoc', STATE], sequence: ['seqdoc', SEQUENCE], activity: ['actdoc', ACTIVITY] };

function grammarFor(kind) {
  const kinds = BY_KIND[kind] ? [kind] : Object.keys(BY_KIND);
  const roots = kinds.map(k => BY_KIND[k][0]).join(' | ');
  return 'root ::= ' + roots + '\n' + COMMON + kinds.map(k => BY_KIND[k][1]).join('\n');
}

module.exports = { grammarFor };
