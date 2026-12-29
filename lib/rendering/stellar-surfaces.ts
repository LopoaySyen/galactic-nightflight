// Component radii in nominal solar units. A catalogue location identifies the
// system. These models do not resolve binary or pulsation ephemerides.
export const stellarSurfaces = [
  {id:'hip-70890',name:'比邻星',nameEn:'Proxima Centauri',radius:.1542,error:.0045,
    source:'https://arxiv.org/abs/1611.03495',reference:'Kervella et al. · 2017'},
  {id:'hip-32349',name:'天狼星 A',nameEn:'Sirius A',radius:1.711,error:.013,
    source:'https://arxiv.org/abs/astro-ph/0306604',reference:'Kervella et al. · 2003'},
  {id:'hip-69673',name:'大角星',nameEn:'Arcturus',radius:25.4,error:.2,
    source:'https://arxiv.org/abs/1109.4425',reference:'Ramírez & Allende Prieto · 2011'},
  {id:'hip-11767',name:'北极星 Aa',nameEn:'Polaris Aa',radius:46.27,error:.42,
    source:'https://arxiv.org/abs/2407.09641',reference:'Evans et al. · 2024'},
] as const;
