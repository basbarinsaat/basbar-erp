export const metadata = {title:"Deneme kayıtları · BAŞBAR DİJİTAL YAZILIM",robots:{index:false,follow:false}};
const groups: [string,string[],string[][]][] = [
  [
    "Projeler",
    [
      "Proje",
      "Alış faturaları",
      "Satış faturaları",
      "Nakit tahsilat",
      "Gönderilen havale"
    ],
    [
      [
        "B5D17 Deneme Projesi 1",
        "₺12.000,00",
        "₺14.400,00",
        "₺2.400,00",
        "₺3.000,00"
      ],
      [
        "B5D17 Deneme Projesi 2",
        "₺24.000,00",
        "₺28.800,00",
        "₺4.800,00",
        "₺6.000,00"
      ],
      [
        "B5D17 Deneme Projesi 3",
        "₺36.000,00",
        "₺43.200,00",
        "₺7.200,00",
        "₺9.000,00"
      ],
      [
        "B5D17 Deneme Projesi 4",
        "₺48.000,00",
        "₺57.600,00",
        "₺9.600,00",
        "₺12.000,00"
      ],
      [
        "B5D17 Deneme Projesi 5",
        "₺60.000,00",
        "₺72.000,00",
        "₺12.000,00",
        "₺15.000,00"
      ]
    ]
  ],
  [
    "Cari kartlar",
    [
      "Cari kodu",
      "Unvan"
    ],
    [
      [
        "120.B5D173",
        "B5D17 Deneme Müşteri 3"
      ],
      [
        "120.B5D174",
        "B5D17 Deneme Müşteri 4"
      ],
      [
        "120.B5D175",
        "B5D17 Deneme Müşteri 5"
      ],
      [
        "320.B5D171",
        "B5D17 Deneme Tedarikçi 1"
      ],
      [
        "320.B5D172",
        "B5D17 Deneme Tedarikçi 2"
      ]
    ]
  ],
  [
    "Stok kartları",
    [
      "Stok kodu",
      "Malzeme",
      "Kalan miktar"
    ],
    [
      [
        "B5D17-1",
        "B5D17 Deneme Malzemesi 1",
        "5 adet"
      ],
      [
        "B5D17-2",
        "B5D17 Deneme Malzemesi 2",
        "10 adet"
      ],
      [
        "B5D17-3",
        "B5D17 Deneme Malzemesi 3",
        "15 adet"
      ],
      [
        "B5D17-4",
        "B5D17 Deneme Malzemesi 4",
        "20 adet"
      ],
      [
        "B5D17-5",
        "B5D17 Deneme Malzemesi 5",
        "25 adet"
      ]
    ]
  ],
  [
    "Alış faturaları",
    [
      "Tarih",
      "Belge",
      "Cari",
      "Proje",
      "Tutar"
    ],
    [
      [
        "2026-12-17",
        "B5D17-1-AL",
        "B5D17 Deneme Tedarikçi 1",
        "B5D17 Deneme Projesi 1",
        "₺12.000,00"
      ],
      [
        "2026-12-17",
        "B5D17-2-AL",
        "B5D17 Deneme Tedarikçi 2",
        "B5D17 Deneme Projesi 2",
        "₺24.000,00"
      ],
      [
        "2026-12-17",
        "B5D17-3-AL",
        "B5D17 Deneme Tedarikçi 1",
        "B5D17 Deneme Projesi 3",
        "₺36.000,00"
      ],
      [
        "2026-12-17",
        "B5D17-4-AL",
        "B5D17 Deneme Tedarikçi 2",
        "B5D17 Deneme Projesi 4",
        "₺48.000,00"
      ],
      [
        "2026-12-17",
        "B5D17-5-AL",
        "B5D17 Deneme Tedarikçi 1",
        "B5D17 Deneme Projesi 5",
        "₺60.000,00"
      ]
    ]
  ],
  [
    "Satış faturaları",
    [
      "Tarih",
      "Belge",
      "Cari",
      "Proje",
      "Tutar"
    ],
    [
      [
        "2026-12-17",
        "B5D17-1-SAT",
        "B5D17 Deneme Müşteri 3",
        "B5D17 Deneme Projesi 1",
        "₺14.400,00"
      ],
      [
        "2026-12-17",
        "B5D17-2-SAT",
        "B5D17 Deneme Müşteri 4",
        "B5D17 Deneme Projesi 2",
        "₺28.800,00"
      ],
      [
        "2026-12-17",
        "B5D17-3-SAT",
        "B5D17 Deneme Müşteri 5",
        "B5D17 Deneme Projesi 3",
        "₺43.200,00"
      ],
      [
        "2026-12-17",
        "B5D17-4-SAT",
        "B5D17 Deneme Müşteri 3",
        "B5D17 Deneme Projesi 4",
        "₺57.600,00"
      ],
      [
        "2026-12-17",
        "B5D17-5-SAT",
        "B5D17 Deneme Müşteri 4",
        "B5D17 Deneme Projesi 5",
        "₺72.000,00"
      ]
    ]
  ],
  [
    "Nakit tahsilatlar",
    [
      "Tarih",
      "Belge",
      "Cari",
      "Proje",
      "Tutar"
    ],
    [
      [
        "2026-12-17",
        "B5D17-1-NT",
        "B5D17 Deneme Müşteri 3",
        "B5D17 Deneme Projesi 1",
        "₺2.400,00"
      ],
      [
        "2026-12-17",
        "B5D17-2-NT",
        "B5D17 Deneme Müşteri 4",
        "B5D17 Deneme Projesi 2",
        "₺4.800,00"
      ],
      [
        "2026-12-17",
        "B5D17-3-NT",
        "B5D17 Deneme Müşteri 5",
        "B5D17 Deneme Projesi 3",
        "₺7.200,00"
      ],
      [
        "2026-12-17",
        "B5D17-4-NT",
        "B5D17 Deneme Müşteri 3",
        "B5D17 Deneme Projesi 4",
        "₺9.600,00"
      ],
      [
        "2026-12-17",
        "B5D17-5-NT",
        "B5D17 Deneme Müşteri 4",
        "B5D17 Deneme Projesi 5",
        "₺12.000,00"
      ]
    ]
  ],
  [
    "Gönderilen havaleler",
    [
      "Tarih",
      "Belge",
      "Cari",
      "Proje",
      "Tutar"
    ],
    [
      [
        "2026-12-17",
        "P-B5D17-1-HV",
        "B5D17 Deneme Tedarikçi 1",
        "B5D17 Deneme Projesi 1",
        "₺3.000,00"
      ],
      [
        "2026-12-17",
        "P-B5D17-2-HV",
        "B5D17 Deneme Tedarikçi 2",
        "B5D17 Deneme Projesi 2",
        "₺6.000,00"
      ],
      [
        "2026-12-17",
        "P-B5D17-3-HV",
        "B5D17 Deneme Tedarikçi 1",
        "B5D17 Deneme Projesi 3",
        "₺9.000,00"
      ],
      [
        "2026-12-17",
        "P-B5D17-4-HV",
        "B5D17 Deneme Tedarikçi 2",
        "B5D17 Deneme Projesi 4",
        "₺12.000,00"
      ],
      [
        "2026-12-17",
        "P-B5D17-5-HV",
        "B5D17 Deneme Tedarikçi 1",
        "B5D17 Deneme Projesi 5",
        "₺15.000,00"
      ]
    ]
  ],
  [
    "Alınan çekler",
    [
      "Çek numarası",
      "Cari",
      "Proje",
      "Vade",
      "Tutar"
    ],
    [
      [
        "B5D17-1-AC",
        "B5D17 Deneme Müşteri 3",
        "B5D17 Deneme Projesi 1",
        "2027-03-17",
        "₺4.000,00"
      ],
      [
        "B5D17-4-AC",
        "B5D17 Deneme Müşteri 3",
        "B5D17 Deneme Projesi 4",
        "2027-03-17",
        "₺16.000,00"
      ],
      [
        "B5D17-2-AC",
        "B5D17 Deneme Müşteri 4",
        "B5D17 Deneme Projesi 2",
        "2027-03-17",
        "₺8.000,00"
      ],
      [
        "B5D17-5-AC",
        "B5D17 Deneme Müşteri 4",
        "B5D17 Deneme Projesi 5",
        "2027-03-17",
        "₺20.000,00"
      ],
      [
        "B5D17-3-AC",
        "B5D17 Deneme Müşteri 5",
        "B5D17 Deneme Projesi 3",
        "2027-03-17",
        "₺12.000,00"
      ]
    ]
  ],
  [
    "Verilen çekler",
    [
      "Çek numarası",
      "Cari",
      "Proje",
      "Vade",
      "Tutar"
    ],
    [
      [
        "B5D17-1-VC",
        "B5D17 Deneme Tedarikçi 1",
        "B5D17 Deneme Projesi 1",
        "2027-03-17",
        "₺5.000,00"
      ],
      [
        "B5D17-3-VC",
        "B5D17 Deneme Tedarikçi 1",
        "B5D17 Deneme Projesi 3",
        "2027-03-17",
        "₺15.000,00"
      ],
      [
        "B5D17-5-VC",
        "B5D17 Deneme Tedarikçi 1",
        "B5D17 Deneme Projesi 5",
        "2027-03-17",
        "₺25.000,00"
      ],
      [
        "B5D17-2-VC",
        "B5D17 Deneme Tedarikçi 2",
        "B5D17 Deneme Projesi 2",
        "2027-03-17",
        "₺10.000,00"
      ],
      [
        "B5D17-4-VC",
        "B5D17 Deneme Tedarikçi 2",
        "B5D17 Deneme Projesi 4",
        "2027-03-17",
        "₺20.000,00"
      ]
    ]
  ]
];
export default function DemoRecords(){
  return <main style={{maxWidth:1100,margin:"auto",padding:"28px 16px 60px",color:"#172840"}}>
    <header style={{borderBottom:"3px solid #b59250",paddingBottom:16}}><small>BAŞBAR DİJİTAL YAZILIM</small><h1 style={{fontSize:26,fontWeight:700}}>Deneme kayıtları · B5D17</h1><p>17 Aralık 2026 · CHREV-A test şirketinden 45 örnek kayıt · Salt okunur kopya</p></header>
    <nav aria-label="Kayıt türleri" style={{display:"flex",gap:8,flexWrap:"wrap",margin:"18px 0"}}>{groups.map(([title],i)=><a key={title} href={"#grup-"+i} style={{padding:"6px 10px",background:"#eef2f6",borderRadius:4}}>{title}</a>)}</nav>
    {groups.map(([title,cols,rows],i)=><section key={title} id={"grup-"+i} style={{margin:"24px 0",scrollMarginTop:12}}><h2 style={{fontWeight:700,marginBottom:6}}>{title} · {rows.length}</h2><div style={{overflowX:"auto"}}><table style={{width:"100%",borderCollapse:"collapse",textAlign:"left",fontSize:14}}><thead><tr>{cols.map(c=><th style={{padding:8,background:"#21364a",color:"white",whiteSpace:"nowrap"}} key={c}>{c}</th>)}</tr></thead><tbody>{rows.map((row,j)=><tr key={j} style={{background:j%2?"#f3f6f8":"white"}}>{row.map((cell,k)=><td key={k} style={{padding:8,borderBottom:"1px solid #dae0e6",whiteSpace:"nowrap"}}>{cell}</td>)}</tr>)}</tbody></table></div></section>)}
    <a href="/">Yönetim Paneline dön</a>
  </main>
}