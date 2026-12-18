const KINDS = { c: 'crab', s: 'starfish', n: 'snail', a: 'anemone' };

export function decodeBoard([size, par, occupants, ...rows]) {
  const cells = rows.flatMap(row => row.split(' ').map(tile => {
    if (tile === '####') return null;
    const [current, habitat, stone, channel] = tile;
    return {
      current: current === '.' ? null : current,
      habitat: KINDS[habitat] ?? null,
      socket: stone === '+' || channel !== '.'
        ? { stone: stone === '+', channel: channel === '.' ? null : channel }
        : null,
    };
  }));
  const creatures = occupants.split(' ').map(([kind, ...cell]) => ({
    kind: KINDS[kind],
    cell: Number(cell.join('')),
  }));
  return { size, par, cells, creatures };
}
// Known, finite backup boards for seeds that exhaust the generation budget.
export const FALLBACK_BOARDS = [
  [3,1,"c1","S... E.+. Sc+.","E... W... N...","E.+. W... N..."],
  [3,1,"c7","S.+. .... W...","S... .... Sc+.","E... E.+. W..N"],
  [3,3,"c4 s8","E... S... W.+.","Nc+. S..W S..N","E... Ns.. N..W"],
  [4,3,"c5 s13 n12",".c.. ...E S... S...","N... N..W E... ....","Nn+. ..+. .... ....","N..N N..E .s.. N..."],
  [4,5,"c5 s9 n3 a14","E... S... En+. S..W","Nc+. N..W S... N...","Ns.E S..W Ea.. S...",".... E... W..N W..."],
  [4,5,"c3 s1 n12 a6","Es.S S..W E... W..S","N... .a+. N..W Wc+S",".... .... .... N...","E.+E Wn+. N... W..."],
  [4,4,"c5 s2 n7 a11 c1","S... S..W E.+. .s..",".... E..S ..+N N.+S",".... Ec+. S... Nn+S","N... E... W... Wa.N"],
  [5,5,"c8 s14 n15 a7 c2","S... E... E.+W Wc+. S..W",".... E... E..E Ea.N N...",".... N... S... Ss+. ..+W","...S E... .... .... N...","En+N N... E... W... ...."],
  [5,5,"c14 s3 n17 a10 c19","S... W... .s.. S..W ....","Na+S S... .... E.+. ..+.","..+N W... #### Wc+. N..W","N... #### E..S .... S.+N","N... E... Wn.. W... W..."],
  [5,6,"c3 s11 n0 a14 c2","S.+E Sn+. W..E S..E Sc+W","N... Ss+. #### ..+N N...","S... ..+N E... Sa+N ...W","S... W... E.+. E... S...","E... .... .... .... N..."],
];
