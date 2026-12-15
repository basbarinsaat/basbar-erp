// Curated local selection catalog; labels are not vehicle-registration validation.
// Edit centrally to extend the list without changing database records.
export const VEHICLE_MODELS: Record<string, readonly string[]> = {
 "Audi":["A1","A3","A4","A5","A6","A7","A8","Q2","Q3","Q4 e-tron","Q5","Q7","Q8","e-tron"],
 "BMW":["1 Serisi","2 Serisi","3 Serisi","4 Serisi","5 Serisi","7 Serisi","X1","X2","X3","X4","X5","X6","X7","i3","i4","i5","iX"],
 "Mercedes-Benz":["A Serisi","B Serisi","C Serisi","E Serisi","S Serisi","CLA","CLS","GLA","GLB","GLC","GLE","GLS","Vito","Sprinter"],
 "Volkswagen":["Polo","Golf","Passat","Jetta","Tiguan","T-Roc","Touareg","Caddy","Transporter","Amarok","ID.3","ID.4","ID.7"],
 "Renault":["Clio","Megane","Fluence","Talisman","Captur","Kadjar","Austral","Koleos","Symbol","Kangoo","Master","Rafale"],
 "Fiat":["Egea","Linea","Punto","500","500X","Panda","Doblo","Fiorino","Ducato","Tipo"],
 "Ford":["Fiesta","Focus","Mondeo","Puma","Kuga","EcoSport","Ranger","Transit","Tourneo Courier","Tourneo Connect","Mustang"],
 "Toyota":["Corolla","Corolla Cross","Yaris","Yaris Cross","C-HR","RAV4","Camry","Hilux","Land Cruiser","Proace"],
 "Hyundai":["i10","i20","i30","Accent Blue","Elantra","Bayon","Kona","Tucson","Santa Fe","IONIQ 5","IONIQ 6"],
 "Kia":["Picanto","Rio","Ceed","Stonic","Sportage","Sorento","Niro","EV3","EV6","EV9"],
 "Peugeot":["106","206","207","208","301","308","408","508","2008","3008","5008","Partner","Rifter"],
 "Citroën":["C1","C2","C3","C3 Aircross","C4","C4 X","C5 Aircross","Berlingo","Jumpy"],
 "Opel":["Corsa","Astra","Insignia","Mokka","Crossland","Grandland","Combo","Vivaro"],
 "Škoda":["Fabia","Scala","Octavia","Superb","Kamiq","Karoq","Kodiaq","Enyaq"],
 "SEAT":["Ibiza","Leon","Arona","Ateca","Tarraco"],
 "Cupra":["Formentor","Leon","Born","Tavascan","Terramar"],
 "Nissan":["Micra","Note","Juke","Qashqai","X-Trail","Navara","Leaf","Pulsar"],
 "Honda":["Civic","City","Jazz","HR-V","CR-V","Accord","ZR-V","e:Ny1"],
 "Volvo":["S40","S60","S90","V40","V60","XC40","XC60","XC90","EX30"],
 "Land Rover":["Defender","Discovery","Discovery Sport","Range Rover","Range Rover Sport","Range Rover Evoque","Range Rover Velar"],
 "Jeep":["Renegade","Compass","Cherokee","Grand Cherokee","Wrangler","Avenger"],
 "Porsche":["911","718 Cayman","Boxster","Macan","Cayenne","Panamera","Taycan"],
 "Tesla":["Model 3","Model Y","Model S","Model X"],
 "Togg":["T10X","T10F"],
 "BYD":["Atto 3","Dolphin","Seal","Seal U","Han","Tang"],
 "Chery":["Omoda 5","Tiggo 7 Pro","Tiggo 8 Pro","Tiggo 4"],
 "Dacia":["Sandero","Sandero Stepway","Logan","Duster","Jogger","Spring"],
 "Suzuki":["Swift","Vitara","S-Cross","Jimny","Baleno"],
 "Mazda":["Mazda 2","Mazda 3","Mazda 6","CX-3","CX-5","CX-30","CX-60","MX-5"],
 "Mitsubishi":["Colt","Lancer","ASX","Outlander","L200","Eclipse Cross"],
 "MG":["MG4","ZS","HS","Marvel R","MG5","Cyberster"],
 "MINI":["Cooper","Countryman","Clubman","Paceman"],
 "Subaru":["Impreza","Forester","XV","Outback","BRZ"],
 "Alfa Romeo":["Giulietta","Giulia","Stelvio","Tonale","Junior"],
 "Lexus":["IS","ES","NX","RX","UX","LBX"],
 "Jaguar":["XE","XF","F-Pace","E-Pace","I-Pace"],
 "Chevrolet":["Aveo","Cruze","Captiva","Spark","Camaro"],
 "Honda Motosiklet":["PCX","Forza","CBR","Africa Twin","NC750X"],
 "Yamaha":["NMAX","XMAX","MT-07","MT-09","R25","Tracer 9"],
 "Kawasaki":["Ninja","Z650","Versys","Vulcan"],
 "Isuzu":["D-Max","NPR","NQR","Novo"],
 "Iveco":["Daily","Eurocargo","S-Way"],
 "MAN":["TGE","TGL","TGM","TGX"],
 "Scania":["P Serisi","G Serisi","R Serisi","S Serisi"],
 "Diğer":["Diğer model"]
};
export const VEHICLE_BRANDS=Object.keys(VEHICLE_MODELS).sort((a,b)=>a.localeCompare(b,"tr"));
export const VEHICLE_YEARS=Array.from({length:2027-1950+1},(_,i)=>2027-i);
export const APARTMENT_TYPES=["1+1","2+1","3+1","4+1","5+1"] as const;
export const PROPERTY_KINDS={
 apartment:"Daire",shop:"Dükkân",land:"Arsa",office:"Ofis",other:"Diğer taşınmaz",
} as const;
export function validVehicleSelection(brand:string,model:string,year:number){
 return !!VEHICLE_MODELS[brand]?.includes(model) && VEHICLE_YEARS.includes(year);
}
