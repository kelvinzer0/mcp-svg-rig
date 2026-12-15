/**
 * GENERATED FILE — do not edit by hand.
 *
 * Extracted from `datashet/*.html` by `scripts/extract-datasheets.mjs`.
 * Re-run `npm run extract:datasheets` after changing any datasheet.
 */
import type { RigDatasheet } from "./types";

export const DATASHEETS: RigDatasheet[] = [
  {
    "id": "panggung-rig-anti-pretel",
    "title": "Panggung rig anti-pretel",
    "description": "Demo boneka SVG enam sendi yang bisa digerakkan. Pilih gerakan idle, jalan, lambai, atau lompat, atau geser tiap sendi sendiri dan tampilkan titik paku sendinya.",
    "sourceFile": "datashet/Panggung rig anti-pretel.html",
    "viewBox": "-150 -180 300 320",
    "parameters": [
      {
        "name": "kepala",
        "label": "Kepala",
        "min": -35,
        "max": 35,
        "defaultValue": 0,
        "unit": "°",
        "pivot": [
          0,
          -78
        ],
        "targetId": "kepala",
        "kind": "joint"
      },
      {
        "name": "badan",
        "label": "Badan",
        "min": -40,
        "max": 40,
        "defaultValue": 0,
        "unit": "°",
        "pivot": [
          0,
          0
        ],
        "targetId": "badan",
        "kind": "joint"
      },
      {
        "name": "tanganKiri",
        "label": "Tangan kiri",
        "min": -165,
        "max": 165,
        "defaultValue": 0,
        "unit": "°",
        "pivot": [
          -22,
          -72
        ],
        "targetId": "tanganKiri",
        "kind": "joint"
      },
      {
        "name": "tanganKanan",
        "label": "Tangan kanan",
        "min": -165,
        "max": 165,
        "defaultValue": 0,
        "unit": "°",
        "pivot": [
          22,
          -72
        ],
        "targetId": "tanganKanan",
        "kind": "joint"
      },
      {
        "name": "kakiKiri",
        "label": "Kaki kiri",
        "min": -85,
        "max": 85,
        "defaultValue": 0,
        "unit": "°",
        "pivot": [
          -11,
          0
        ],
        "targetId": "kakiKiri",
        "kind": "joint"
      },
      {
        "name": "kakiKanan",
        "label": "Kaki kanan",
        "min": -85,
        "max": 85,
        "defaultValue": 0,
        "unit": "°",
        "pivot": [
          11,
          0
        ],
        "targetId": "kakiKanan",
        "kind": "joint"
      }
    ],
    "modes": [
      "idle",
      "jalan",
      "lambai",
      "lompat",
      "manual"
    ],
    "shapes": [
      {
        "tag": "line",
        "attrs": {
          "x1": "-150",
          "y1": "84",
          "x2": "150",
          "y2": "84",
          "stroke": "#8aa0ae",
          "stroke-width": "2"
        }
      },
      {
        "tag": "g",
        "id": "root",
        "attrs": {
          "id": "root"
        }
      },
      {
        "tag": "g",
        "id": "kakiKiri",
        "attrs": {
          "id": "kakiKiri"
        }
      },
      {
        "tag": "g",
        "id": "badan",
        "attrs": {
          "id": "badan"
        }
      },
      {
        "tag": "g",
        "id": "tanganKiri",
        "attrs": {
          "id": "tanganKiri"
        }
      },
      {
        "tag": "rect",
        "attrs": {
          "x": "-22",
          "y": "-80",
          "width": "44",
          "height": "92",
          "rx": "18",
          "fill": "#e2a33b"
        }
      },
      {
        "tag": "circle",
        "attrs": {
          "cx": "0",
          "cy": "-48",
          "r": "9",
          "fill": "#fff3d6"
        }
      },
      {
        "tag": "g",
        "id": "kepala",
        "attrs": {
          "id": "kepala"
        }
      },
      {
        "tag": "rect",
        "attrs": {
          "x": "-7",
          "y": "-14",
          "width": "14",
          "height": "24",
          "rx": "7",
          "fill": "#8a98a3"
        }
      },
      {
        "tag": "rect",
        "attrs": {
          "x": "-25",
          "y": "-58",
          "width": "50",
          "height": "48",
          "rx": "18",
          "fill": "#f0c064"
        }
      },
      {
        "tag": "rect",
        "attrs": {
          "x": "-18",
          "y": "-46",
          "width": "36",
          "height": "18",
          "rx": "9",
          "fill": "#1d2b36"
        }
      },
      {
        "tag": "circle",
        "attrs": {
          "cx": "-7",
          "cy": "-37",
          "r": "3.5",
          "fill": "#8ff0ff"
        }
      },
      {
        "tag": "circle",
        "attrs": {
          "cx": "7",
          "cy": "-37",
          "r": "3.5",
          "fill": "#8ff0ff"
        }
      },
      {
        "tag": "g",
        "id": "tanganKanan",
        "attrs": {
          "id": "tanganKanan"
        }
      },
      {
        "tag": "g",
        "id": "kakiKanan",
        "attrs": {
          "id": "kakiKanan"
        }
      },
      {
        "tag": "g",
        "id": "paku",
        "attrs": {
          "id": "paku"
        }
      }
    ],
    "pivots": [
      {
        "name": "kepala",
        "elementId": "kepala",
        "x": 0,
        "y": -78
      },
      {
        "name": "badan",
        "elementId": "badan",
        "x": 0,
        "y": 0
      },
      {
        "name": "tanganKiri",
        "elementId": "tanganKiri",
        "x": -22,
        "y": -72
      },
      {
        "name": "tanganKanan",
        "elementId": "tanganKanan",
        "x": 22,
        "y": -72
      },
      {
        "name": "kakiKiri",
        "elementId": "kakiKiri",
        "x": -11,
        "y": 0
      },
      {
        "name": "kakiKanan",
        "elementId": "kakiKanan",
        "x": 11,
        "y": 0
      }
    ]
  },
  {
    "id": "rig-anjing-berkaki-empat",
    "title": "Rig anjing berkaki empat",
    "description": "Demo anjing SVG berkaki empat dengan paku sendi. Pilih gerakan idle, jalan, lari, atau duduk, atau geser tiap sendi sendiri dan tampilkan titik pakunya.",
    "sourceFile": "datashet/Rig anjing berkaki empat.html",
    "viewBox": "-90 -120 300 210",
    "parameters": [
      {
        "name": "badan",
        "label": "Badan",
        "min": -35,
        "max": 35,
        "defaultValue": 0,
        "unit": "°",
        "pivot": [
          0,
          0
        ],
        "targetId": "badan",
        "kind": "joint"
      },
      {
        "name": "kepala",
        "label": "Kepala",
        "min": -40,
        "max": 50,
        "defaultValue": 0,
        "unit": "°",
        "pivot": [
          108,
          -10
        ],
        "targetId": "kepala",
        "kind": "joint"
      },
      {
        "name": "ekor",
        "label": "Ekor",
        "min": -110,
        "max": 30,
        "defaultValue": 0,
        "unit": "°",
        "pivot": [
          -14,
          -10
        ],
        "targetId": "ekor",
        "kind": "joint"
      },
      {
        "name": "depanDekat",
        "label": "Depan dekat",
        "min": -70,
        "max": 70,
        "defaultValue": 0,
        "unit": "°",
        "pivot": [
          100,
          0
        ],
        "targetId": "depanDekat",
        "kind": "joint"
      },
      {
        "name": "depanJauh",
        "label": "Depan jauh",
        "min": -70,
        "max": 70,
        "defaultValue": 0,
        "unit": "°",
        "pivot": [
          92,
          0
        ],
        "targetId": "depanJauh",
        "kind": "joint"
      },
      {
        "name": "belakangDekat",
        "label": "Belakang dekat",
        "min": -85,
        "max": 70,
        "defaultValue": 0,
        "unit": "°",
        "pivot": [
          0,
          0
        ],
        "targetId": "belakangDekat",
        "kind": "joint"
      },
      {
        "name": "belakangJauh",
        "label": "Belakang jauh",
        "min": -85,
        "max": 70,
        "defaultValue": 0,
        "unit": "°",
        "pivot": [
          -8,
          0
        ],
        "targetId": "belakangJauh",
        "kind": "joint"
      }
    ],
    "modes": [
      "idle",
      "jalan",
      "lari",
      "duduk",
      "manual"
    ],
    "shapes": [
      {
        "tag": "line",
        "attrs": {
          "x1": "-90",
          "y1": "70",
          "x2": "210",
          "y2": "70",
          "stroke": "#8a9c86",
          "stroke-width": "2"
        }
      },
      {
        "tag": "g",
        "id": "badan",
        "attrs": {
          "id": "badan"
        }
      },
      {
        "tag": "g",
        "id": "belakangJauh",
        "attrs": {
          "id": "belakangJauh"
        }
      },
      {
        "tag": "g",
        "id": "depanJauh",
        "attrs": {
          "id": "depanJauh"
        }
      },
      {
        "tag": "g",
        "id": "ekor",
        "attrs": {
          "id": "ekor"
        }
      },
      {
        "tag": "rect",
        "attrs": {
          "x": "-7",
          "y": "-52",
          "width": "14",
          "height": "62",
          "rx": "7",
          "fill": "#c9843d"
        }
      },
      {
        "tag": "rect",
        "attrs": {
          "x": "-22",
          "y": "-28",
          "width": "144",
          "height": "52",
          "rx": "26",
          "fill": "#d99548"
        }
      },
      {
        "tag": "g",
        "id": "kepala",
        "attrs": {
          "id": "kepala"
        }
      },
      {
        "tag": "rect",
        "attrs": {
          "x": "-13",
          "y": "-34",
          "width": "26",
          "height": "46",
          "rx": "13",
          "fill": "#d99548"
        }
      },
      {
        "tag": "rect",
        "attrs": {
          "x": "-18",
          "y": "-60",
          "width": "52",
          "height": "44",
          "rx": "20",
          "fill": "#e3a458"
        }
      },
      {
        "tag": "rect",
        "attrs": {
          "x": "18",
          "y": "-40",
          "width": "32",
          "height": "22",
          "rx": "11",
          "fill": "#f4d3a4"
        }
      },
      {
        "tag": "circle",
        "attrs": {
          "cx": "49",
          "cy": "-34",
          "r": "5",
          "fill": "#2b2118"
        }
      },
      {
        "tag": "circle",
        "attrs": {
          "cx": "14",
          "cy": "-44",
          "r": "4",
          "fill": "#2b2118"
        }
      },
      {
        "tag": "rect",
        "attrs": {
          "x": "-14",
          "y": "-62",
          "width": "18",
          "height": "38",
          "rx": "9",
          "fill": "#8a5427"
        }
      },
      {
        "tag": "g",
        "id": "belakangDekat",
        "attrs": {
          "id": "belakangDekat"
        }
      },
      {
        "tag": "g",
        "id": "depanDekat",
        "attrs": {
          "id": "depanDekat"
        }
      },
      {
        "tag": "g",
        "id": "paku",
        "attrs": {
          "id": "paku"
        }
      }
    ],
    "pivots": [
      {
        "name": "badan",
        "elementId": "badan",
        "x": 0,
        "y": 0
      },
      {
        "name": "kepala",
        "elementId": "kepala",
        "x": 108,
        "y": -10
      },
      {
        "name": "ekor",
        "elementId": "ekor",
        "x": -14,
        "y": -10
      },
      {
        "name": "depanDekat",
        "elementId": "depanDekat",
        "x": 100,
        "y": 0
      },
      {
        "name": "depanJauh",
        "elementId": "depanJauh",
        "x": 92,
        "y": 0
      },
      {
        "name": "belakangDekat",
        "elementId": "belakangDekat",
        "x": 0,
        "y": 0
      },
      {
        "name": "belakangJauh",
        "elementId": "belakangJauh",
        "x": -8,
        "y": 0
      }
    ]
  },
  {
    "id": "rig-ayam-berkaki-dua",
    "title": "Rig ayam berkaki dua",
    "description": "Demo ayam SVG berkaki dua dengan paku sendi. Pilih gerakan idle, jalan, lari, patuk, atau kepak, atau geser tiap sendi sendiri dan tampilkan titik pakunya.",
    "sourceFile": "datashet/Rig ayam berkaki dua.html",
    "viewBox": "-110 -130 220 210",
    "parameters": [
      {
        "name": "badan",
        "label": "Badan",
        "min": -35,
        "max": 45,
        "defaultValue": 0,
        "unit": "°",
        "pivot": [
          0,
          0
        ],
        "targetId": "badan",
        "kind": "joint"
      },
      {
        "name": "kepala",
        "label": "Kepala",
        "min": -40,
        "max": 90,
        "defaultValue": 0,
        "unit": "°",
        "pivot": [
          26,
          -30
        ],
        "targetId": "kepala",
        "kind": "joint"
      },
      {
        "name": "ekor",
        "label": "Ekor",
        "min": -40,
        "max": 40,
        "defaultValue": 0,
        "unit": "°",
        "pivot": [
          -38,
          -28
        ],
        "targetId": "ekor",
        "kind": "joint"
      },
      {
        "name": "sayap",
        "label": "Sayap",
        "min": -20,
        "max": 110,
        "defaultValue": 0,
        "unit": "°",
        "pivot": [
          12,
          -30
        ],
        "targetId": "sayap",
        "kind": "joint"
      },
      {
        "name": "kakiDekat",
        "label": "Kaki dekat",
        "min": -75,
        "max": 75,
        "defaultValue": 0,
        "unit": "°",
        "pivot": [
          4,
          0
        ],
        "targetId": "kakiDekat",
        "kind": "joint"
      },
      {
        "name": "kakiJauh",
        "label": "Kaki jauh",
        "min": -75,
        "max": 75,
        "defaultValue": 0,
        "unit": "°",
        "pivot": [
          -8,
          0
        ],
        "targetId": "kakiJauh",
        "kind": "joint"
      }
    ],
    "modes": [
      "idle",
      "jalan",
      "lari",
      "patuk",
      "kepak",
      "manual"
    ],
    "shapes": [
      {
        "tag": "line",
        "attrs": {
          "x1": "-110",
          "y1": "60",
          "x2": "110",
          "y2": "60",
          "stroke": "#a8977a",
          "stroke-width": "2"
        }
      },
      {
        "tag": "g",
        "id": "badan",
        "attrs": {
          "id": "badan"
        }
      },
      {
        "tag": "g",
        "id": "kakiJauh",
        "attrs": {
          "id": "kakiJauh"
        }
      },
      {
        "tag": "g",
        "id": "ekor",
        "attrs": {
          "id": "ekor"
        }
      },
      {
        "tag": "ellipse",
        "attrs": {
          "cx": "-14",
          "cy": "-20",
          "rx": "11",
          "ry": "34",
          "transform": "rotate(-35 -14 -20)",
          "fill": "#7a3324"
        }
      },
      {
        "tag": "ellipse",
        "attrs": {
          "cx": "-2",
          "cy": "-18",
          "rx": "48",
          "ry": "34",
          "fill": "#f1ead9",
          "stroke": "#cbbd9e"
        }
      },
      {
        "tag": "g",
        "id": "kepala",
        "attrs": {
          "id": "kepala"
        }
      },
      {
        "tag": "rect",
        "attrs": {
          "x": "-12",
          "y": "-42",
          "width": "24",
          "height": "56",
          "rx": "12",
          "fill": "#f1ead9"
        }
      },
      {
        "tag": "circle",
        "attrs": {
          "cx": "6",
          "cy": "-58",
          "r": "7",
          "fill": "#c8402c"
        }
      },
      {
        "tag": "circle",
        "attrs": {
          "cx": "16",
          "cy": "-57",
          "r": "6",
          "fill": "#c8402c"
        }
      },
      {
        "tag": "circle",
        "attrs": {
          "cx": "8",
          "cy": "-40",
          "r": "18",
          "fill": "#f1ead9"
        }
      },
      {
        "tag": "path",
        "attrs": {
          "d": "M23 -46L40 -37L23 -32Z",
          "fill": "#e9a21f"
        }
      },
      {
        "tag": "ellipse",
        "attrs": {
          "cx": "23",
          "cy": "-25",
          "rx": "5",
          "ry": "9",
          "fill": "#c8402c"
        }
      },
      {
        "tag": "circle",
        "attrs": {
          "cx": "13",
          "cy": "-43",
          "r": "3.5",
          "fill": "#241a10"
        }
      },
      {
        "tag": "g",
        "id": "kakiDekat",
        "attrs": {
          "id": "kakiDekat"
        }
      },
      {
        "tag": "g",
        "id": "sayap",
        "attrs": {
          "id": "sayap"
        }
      },
      {
        "tag": "ellipse",
        "attrs": {
          "cx": "-22",
          "cy": "6",
          "rx": "34",
          "ry": "18",
          "transform": "rotate(-12 -22 6)",
          "fill": "#e0d3b6",
          "stroke": "#bfae8a"
        }
      },
      {
        "tag": "g",
        "id": "paku",
        "attrs": {
          "id": "paku"
        }
      }
    ],
    "pivots": [
      {
        "name": "badan",
        "elementId": "badan",
        "x": 0,
        "y": 0
      },
      {
        "name": "kepala",
        "elementId": "kepala",
        "x": 26,
        "y": -30
      },
      {
        "name": "ekor",
        "elementId": "ekor",
        "x": -38,
        "y": -28
      },
      {
        "name": "sayap",
        "elementId": "sayap",
        "x": 12,
        "y": -30
      },
      {
        "name": "kakiDekat",
        "elementId": "kakiDekat",
        "x": 4,
        "y": 0
      },
      {
        "name": "kakiJauh",
        "elementId": "kakiJauh",
        "x": -8,
        "y": 0
      }
    ]
  },
  {
    "id": "rig-kendaraan-roda-2-dan-4",
    "title": "Rig kendaraan roda 2 dan 4",
    "description": "Demo motor dan mobil SVG dengan roda berputar pada paku sendi. Pilih diam, jalan, ngebut, rem, atau wheelie, atau atur kecepatan, kemiringan, dan suspensi sendiri.",
    "sourceFile": "datashet/Rig kendaraan roda 2 dan 4.html",
    "viewBox": "-120 -100 240 175",
    "parameters": [
      {
        "name": "laju",
        "label": "Kecepatan",
        "min": -100,
        "max": 100,
        "defaultValue": 0,
        "kind": "control"
      },
      {
        "name": "miring",
        "label": "Miring badan",
        "min": -12,
        "max": 12,
        "defaultValue": 0,
        "kind": "control"
      },
      {
        "name": "susp",
        "label": "Suspensi",
        "min": -6,
        "max": 8,
        "defaultValue": 0,
        "kind": "control"
      },
      {
        "name": "angkat",
        "label": "Angkat depan",
        "min": 0,
        "max": 45,
        "defaultValue": 0,
        "kind": "control"
      }
    ],
    "modes": [
      "diam",
      "jalan",
      "ngebut",
      "rem",
      "wheelie",
      "manual"
    ],
    "shapes": [
      {
        "tag": "line",
        "attrs": {
          "x1": "-120",
          "y1": "54",
          "x2": "120",
          "y2": "54",
          "stroke": "#8f94aa",
          "stroke-width": "2"
        }
      },
      {
        "tag": "line",
        "id": "jalanan",
        "attrs": {
          "id": "jalanan",
          "x1": "-160",
          "y1": "64",
          "x2": "160",
          "y2": "64",
          "stroke": "#8f94aa",
          "stroke-width": "3"
        }
      },
      {
        "tag": "g",
        "id": "kendaraan",
        "attrs": {
          "id": "kendaraan"
        }
      },
      {
        "tag": "g",
        "id": "roda0",
        "attrs": {
          "id": "roda0"
        }
      },
      {
        "tag": "g",
        "id": "roda1",
        "attrs": {
          "id": "roda1"
        }
      },
      {
        "tag": "g",
        "id": "badan",
        "attrs": {
          "id": "badan"
        }
      },
      {
        "tag": "g",
        "id": "paku",
        "attrs": {
          "id": "paku"
        }
      }
    ],
    "pivots": [
      {
        "name": "Motor-roda-kiri",
        "x": -58,
        "y": 30
      },
      {
        "name": "Motor-roda-kanan",
        "x": 58,
        "y": 30
      },
      {
        "name": "Mobil-roda-kiri",
        "x": -56,
        "y": 30
      },
      {
        "name": "Mobil-roda-kanan",
        "x": 56,
        "y": 30
      }
    ],
    "variants": [
      {
        "name": "Motor",
        "wheelOffsetX": 58,
        "wheelY": 30
      },
      {
        "name": "Mobil",
        "wheelOffsetX": 56,
        "wheelY": 30
      }
    ]
  },
  {
    "id": "rig-kepala",
    "title": "Rig kepala",
    "description": "Demo rig kepala SVG dengan leher, alis, mata, kedip, dan mulut. Pilih ekspresi atau geser tiap kontrol sendiri.",
    "sourceFile": "datashet/Rig kepala.html",
    "viewBox": "-80 -140 160 170",
    "parameters": [
      {
        "name": "leher",
        "label": "Leher",
        "min": -35,
        "max": 35,
        "defaultValue": 0,
        "kind": "control",
        "targetId": "kepala",
        "pivot": [
          0,
          0
        ]
      },
      {
        "name": "lirikX",
        "label": "Lirik kiri-kanan",
        "min": -6,
        "max": 6,
        "defaultValue": 0,
        "kind": "control"
      },
      {
        "name": "lirikY",
        "label": "Lirik atas-bawah",
        "min": -4,
        "max": 4,
        "defaultValue": 0,
        "kind": "control"
      },
      {
        "name": "buka",
        "label": "Buka mata",
        "min": 0,
        "max": 100,
        "defaultValue": 100,
        "kind": "control"
      },
      {
        "name": "alis",
        "label": "Angkat alis",
        "min": -6,
        "max": 10,
        "defaultValue": 0,
        "kind": "control"
      },
      {
        "name": "miring",
        "label": "Miring alis",
        "min": -20,
        "max": 20,
        "defaultValue": 0,
        "kind": "control"
      },
      {
        "name": "mulut",
        "label": "Buka mulut",
        "min": 0,
        "max": 100,
        "defaultValue": 0,
        "kind": "control"
      },
      {
        "name": "senyum",
        "label": "Senyum",
        "min": -100,
        "max": 100,
        "defaultValue": 0,
        "kind": "control"
      }
    ],
    "modes": [
      "idle",
      "senang",
      "sedih",
      "marah",
      "kaget",
      "bicara",
      "manual"
    ],
    "shapes": [
      {
        "tag": "rect",
        "attrs": {
          "x": "-14",
          "y": "-24",
          "width": "28",
          "height": "48",
          "rx": "14",
          "fill": "#d99c78"
        }
      },
      {
        "tag": "g",
        "id": "kepala",
        "attrs": {
          "id": "kepala"
        }
      },
      {
        "tag": "ellipse",
        "attrs": {
          "cx": "0",
          "cy": "-60",
          "rx": "50",
          "ry": "56",
          "fill": "#f0bb96"
        }
      },
      {
        "tag": "path",
        "attrs": {
          "d": "M-52-62Q-58-126 0-124Q58-126 52-62Q34-98-10-96Q-36-94-52-62Z",
          "fill": "#3b2a26"
        }
      },
      {
        "tag": "g",
        "id": "mataKi",
        "attrs": {
          "id": "mataKi"
        }
      },
      {
        "tag": "ellipse",
        "attrs": {
          "rx": "11",
          "ry": "9",
          "fill": "#fff"
        }
      },
      {
        "tag": "circle",
        "attrs": {
          "r": "5",
          "fill": "#2b2438"
        }
      },
      {
        "tag": "g",
        "id": "mataKa",
        "attrs": {
          "id": "mataKa"
        }
      },
      {
        "tag": "ellipse",
        "attrs": {
          "rx": "11",
          "ry": "9",
          "fill": "#fff"
        }
      },
      {
        "tag": "circle",
        "attrs": {
          "r": "5",
          "fill": "#2b2438"
        }
      },
      {
        "tag": "rect",
        "id": "alisKi",
        "attrs": {
          "id": "alisKi",
          "x": "-12",
          "y": "-3",
          "width": "24",
          "height": "6",
          "rx": "3",
          "fill": "#3b2a26"
        }
      },
      {
        "tag": "rect",
        "id": "alisKa",
        "attrs": {
          "id": "alisKa",
          "x": "-12",
          "y": "-3",
          "width": "24",
          "height": "6",
          "rx": "3",
          "fill": "#3b2a26"
        }
      },
      {
        "tag": "path",
        "attrs": {
          "d": "M0-56L-5-40H4",
          "fill": "none",
          "stroke": "#c4825f",
          "stroke-width": "3"
        }
      },
      {
        "tag": "path",
        "id": "mulut",
        "attrs": {
          "id": "mulut",
          "fill": "#7a2f3c",
          "stroke": "#7a2f3c",
          "stroke-width": "4"
        }
      },
      {
        "tag": "circle",
        "id": "paku",
        "attrs": {
          "id": "paku",
          "r": "3.5",
          "fill": "#ff3b6b",
          "stroke": "#fff"
        }
      }
    ],
    "pivots": [
      {
        "name": "leher",
        "elementId": "kepala",
        "x": 0,
        "y": 0
      }
    ]
  }
];
