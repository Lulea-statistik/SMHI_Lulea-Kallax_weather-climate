# BASIS och Copernicus – verifiering av variabeldefinitioner

## Källor
- Löptien & Dietze (2014), avsnitt 2–3, tabell 2: https://doi.org/10.5194/essd-6-367-2014
- Historiska data: https://doi.org/10.1594/PANGAEA.832353
- Copernicus Baltic Sea Ice MY, produktmanual november 2025, s. 7, 10–12, 16–18: https://documentation.marine.copernicus.eu/PUM/CMEMS-SEAICE-PUM-011-019.pdf

## Beslut och begränsningar
| BASIS | Copernicus | Bedömning |
|---|---|---|
| CONC, % | ice_concentration, % | Samma övergripande storhet, men historisk koncentration härleds ur kodade istyper och antaganden; slush/shuga ingår inte i historisk totalsumma. Separata källserier. |
| FAST, % | sea_ice_classification | Inte direkt jämförbart: modern klass 3 omfattar även tät drivis. |
| THICK, cm | ice_thickness, cm | Historisk variabel avser jämn is (level ice); modern manual anger tjocklek per gridpunkt utan uttrycklig motsvarande istypsavgränsning. Ingen harmoniserad serie ännu. |

BASIS tjocklek härleds från diskreta originalklasser; vid iskant eller råkar kan tjocklek saknas. Historiska kartor bygger på ojämnt fördelade observationer och expertbedömning; författarna anger att ursprunglig osäkerhet inte kan kvantifieras retrospektivt. Copernicus bygger också på analyserade iskartor men observationsunderlaget har förändrats över tid. Manualen anger veckovisa produkter fram till säsongen 2006/07 och dagliga därefter. Inventera faktiska datum före trendanalys.

## Lokala upplösningstest (inte validering av mätmetod)
- Iskoncentration: https://github.com/Lulea-statistik/SMHI_Lulea-Kallax_weather-climate/actions/runs/46619185090
- Istjocklek: https://github.com/Lulea-statistik/SMHI_Lulea-Kallax_weather-climate/actions/runs/46625021443
- Gemensam yta 2327,21 km² (86,27 % av kommunens havsyta), 8 vintrar, 19 historiska kalendrar.
- Kombinerad geografisk/tidsmässig MAE: maximal observerad koncentration 0,43 procentenheter, maximal observerad daglig medeltjocklek 0,68 cm. Detta är känslighet hos moderna data, inte historisk mätosäkerhet.
- Tjockleksviktningen med iskoncentration förutsätter representativ tjocklek på isbelagd del; detta är en beräkningsmodell, inte en verifierad historisk isvolym.
- 33 datum 2019/20 saknar fullständig regional tjocklek i det gemensamma scenariot.
- Inga generella korrigeringsfaktorer eller sammanhängande trendlinjer över källbytet innan metodskillnaderna hanterats.

Nästa steg: fråga FMI om tjockleken i moderna iskartor avser jämn is eller alla istyper, hur tjockleksintervall representeras och om koncentrationsviktning är lämplig. Kontrollera historiska tjockleksklasser och pröva modern kvantisering. Dokumentera upplösning och källbyten på publik metodsida.
