// Semua masukan dan aturan seleksi data puzzle: dump Lichess yang dipin, katalog, level, opening,
// jatah per koleksi, pembagian sesi, dan pool Puzzle Rush. `yarn build-data` membaca berkas ini.
//
// Untuk pindah ke dump yang lebih baru atau mengubah aturan: ubah berkas ini, jalankan
// `yarn build-data`, periksa diff `static/data/`, lalu commit semuanya bersama.
//
// Dump: `lichess_db_puzzle.csv.zst` dari https://database.lichess.org/#puzzles. Dump-nya tidak punya
// versi, jadi `version` adalah tanggal unduh dan `sha256` mengenali berkasnya.

import type { DatasetConfig } from '../src/lib/build/config.ts';

export const config: DatasetConfig = {
	// Band rating latihan: 400-599, 600-799, ..., 2800-2999. Band ikut mengidentifikasi sesi
	// (koleksi/band/nomor), jadi mengubah batasnya memutus riwayat semua band.
	bands: { rating: { min: 400, max: 2999 }, width: 200 },

	lichess: {
		version: '2026-12-07',
		sha256: '5ca83388981ff2f480ebc2e18f532bef820ec89312ec0583cd5c19a9d52ef12a',

		// Pohon grup katalog; urutannya adalah urutan tampil. Koleksi menyebut grupnya lewat path
		// (slug, atau induk.anak bila bersarang; paling dalam 2 tingkat lewat children).
		catalogGroups: [
			{ slug: 'opening', name: 'Pembukaan' },
			{ slug: 'middlegame', name: 'Middlegame' },
			{ slug: 'endgame', name: 'Endgame' }
		],

		// Filter kualitas latihan per rentang rating. Rentang harus bersambung tanpa celah dan tanpa
		// tumpang tindih, menutup bands.rating persis, dan setiap batasnya jatuh di tepi band. Puzzle
		// rating rendah dan sangat tinggi lebih jarang dimainkan, jadi syaratnya lebih longgar.
		quality: [
			{
				rating: { min: 400, max: 999 },
				maxRatingDeviation: 100,
				minPopularity: 80,
				minPlays: 300
			},
			{
				rating: { min: 1000, max: 1999 },
				maxRatingDeviation: 80,
				minPopularity: 85,
				minPlays: 1000
			},
			{
				rating: { min: 2000, max: 2999 },
				maxRatingDeviation: 90,
				minPopularity: 80,
				minPlays: 500
			}
		],

		// keepOnly dan levels masih dipakai build lama; keduanya diganti quality dan band di tahap 1b.
		// Puzzle yang tidak memenuhi semua syarat ini dibuang: harus di rentang rating dan sudah mapan
		// (deviasi rating rendah, populer, banyak dimainkan).
		keepOnly: {
			rating: { min: 1500, max: 2100 },
			maxRatingDeviation: 80,
			minPopularity: 85,
			minPlays: 1000
		},

		// Level kesulitan. Setiap puzzle mendapat difficulty = nomor levelnya. Middlegame dan endgame
		// punya satu set per level. Level harus bersambung tanpa celah dan menutup keepOnly.rating
		// persis; paling banyak 5 level.
		levels: [
			{ set: 'level-1', name: 'Level 1', rating: { min: 1500, max: 1619 } },
			{ set: 'level-2', name: 'Level 2', rating: { min: 1620, max: 1739 } },
			{ set: 'level-3', name: 'Level 3', rating: { min: 1740, max: 1859 } },
			{ set: 'level-4', name: 'Level 4', rating: { min: 1860, max: 1979 } },
			{ set: 'level-5', name: 'Level 5', rating: { min: 1980, max: 2100 } }
		],

		// Puzzle bertema "opening": satu koleksi per opening, dengan satu set per warna pemain.
		// Warna pemain adalah sisi yang TIDAK jalan di FEN sumber, karena langkah pertama di dump
		// adalah langkah lawan.
		openings: {
			group: 'opening',
			sets: {
				white: { set: 'as-white', name: 'Sebagai Putih' },
				black: { set: 'as-black', name: 'Sebagai Hitam' }
			},

			// Opening diperingkat menurut jumlah puzzle yang lolos keepOnly (dua warna digabung); kalau
			// sama, urut slug. Hanya takeTop teratas yang diimpor, dalam urutan peringkat. Laporan
			// build mencetak beberapa opening tepat di bawah batas untuk dicek saat dump diperbarui.
			takeTop: 50,

			// Jatah puzzle per warna menurut peringkat. Kalau stoknya kurang, diambil seadanya.
			tiers: [
				{ from: 1, to: 10, perColour: 500 },
				{ from: 11, to: 25, perColour: 250 },
				{ from: 26, to: 40, perColour: 100 },
				{ from: 41, to: 50, perColour: 50 }
			],

			// Family yang dibuang sebelum peringkat dihitung. "generic" bukan opening yang bisa
			// dipelajari karena isinya campuran; opening nyata di dalamnya (London, Colle, Budapest,
			// Torre, Wayward Queen) diambil lewat variations di groups. "rare" opening jarang yang
			// tidak ingin dilatih.
			ignore: {
				generic: ['Queens_Pawn_Game', 'Indian_Defense', 'Kings_Pawn_Game', 'Kings_Knight_Opening'],
				rare: [
					'Horwitz_Defense',
					'Vant_Kruijs_Opening',
					'Rat_Defense',
					'Van_Geet_Opening',
					'Mieses_Opening',
					'Saragossa_Opening'
				]
			},

			// Gabungan family Lichess jadi satu koleksi. Tag variation milik sebuah grup menang atas tag
			// family, supaya opening yang diarsipkan Lichess di family generik tetap ketemu. Family
			// yang tidak diklaim dan tidak diabaikan jadi koleksinya sendiri, dinamai dari tag-nya.
			groups: [
				{ slug: 'italian-game', name: 'Italian Game', families: ['Italian_Game', 'Giuoco_Piano'] },
				{
					slug: 'queens-gambit-declined',
					name: "Queen's Gambit Declined",
					families: ['Queens_Gambit_Declined', 'Queens_Gambit', 'Tarrasch_Defense']
				},
				{
					slug: 'kings-gambit',
					name: "King's Gambit",
					families: ['Kings_Gambit', 'Kings_Gambit_Accepted', 'Kings_Gambit_Declined']
				},
				{
					slug: 'petrov-defense',
					name: 'Petrov Defense',
					families: ['Russian_Game', 'Petrovs_Defense']
				},
				{
					slug: 'reti-zukertort',
					name: 'Réti Opening (1.Nf3)',
					families: ['Zukertort_Opening', 'Reti_Opening']
				},
				{
					slug: 'london-system',
					name: 'London System',
					families: ['London_System', 'London_System_with_Be2', 'London_System_with_Bd3'],
					variations: [
						'Queens_Pawn_Game_London_System',
						'Queens_Pawn_Game_Accelerated_London_System',
						'Indian_Defense_London_System'
					]
				},
				{
					slug: 'englund-gambit',
					name: 'Englund Gambit',
					families: [
						'Englund_Gambit',
						'Englund_Gambit_Complex',
						'Englund_Gambit_Declined',
						'Englund_Gambit_Complex_Declined'
					]
				},
				{
					slug: 'vienna-game',
					name: 'Vienna Game',
					families: ['Vienna_Game', 'Vienna_Gambit_with_Max_Lange_Defense']
				},
				{ slug: 'bishops-opening', name: "Bishop's Opening", families: ['Bishops_Opening'] },
				{
					slug: 'four-knights-game',
					name: 'Three & Four Knights',
					families: ['Four_Knights_Game', 'Three_Knights_Opening']
				},
				{
					slug: 'modern-defense',
					name: 'Modern Defense',
					families: ['Modern_Defense', 'Robatsch_Defense']
				},
				{
					slug: 'slav-defense',
					name: 'Slav & Semi-Slav',
					families: ['Slav_Defense', 'Semi-Slav_Defense', 'Semi-Slav_Defense_Accepted']
				},
				{
					slug: 'queens-gambit-accepted',
					name: "Queen's Gambit Accepted",
					families: ['Queens_Gambit_Accepted']
				},
				{
					slug: 'benoni-benko',
					name: 'Benoni & Benko',
					families: [
						'Benoni_Defense',
						'Benko_Gambit',
						'Benko_Gambit_Accepted',
						'Benko_Gambit_Declined'
					]
				},
				{
					slug: 'center-game',
					name: 'Center Game',
					families: ['Center_Game', 'Center_Game_Accepted']
				},
				{
					slug: 'kings-indian-defense',
					name: "King's Indian Defense",
					families: ['Kings_Indian_Defense']
				},
				{
					slug: 'danish-gambit',
					name: 'Danish Gambit',
					families: ['Danish_Gambit', 'Danish_Gambit_Accepted', 'Danish_Gambit_Declined']
				},
				{
					slug: 'blackmar-diemer-gambit',
					name: 'Blackmar-Diemer Gambit',
					families: [
						'Blackmar-Diemer_Gambit',
						'Blackmar-Diemer_Gambit_Accepted',
						'Blackmar-Diemer_Gambit_Declined'
					]
				},
				{
					slug: 'nimzo-queens-indian',
					name: "Nimzo & Queen's Indian",
					families: [
						'Nimzo-Indian_Defense',
						'Queens_Indian_Defense',
						'Queens_Indian_Accelerated',
						'Bogo-Indian_Defense'
					]
				},
				{
					slug: 'trompowsky-torre',
					name: 'Trompowsky & Torre',
					families: ['Trompowsky_Attack', 'Torre_Attack'],
					variations: ['Queens_Pawn_Game_Torre_Attack']
				},
				{
					slug: 'budapest-defense',
					name: 'Budapest Defense',
					variations: ['Indian_Defense_Budapest_Defense']
				},
				{
					slug: 'colle-system',
					name: 'Colle System',
					variations: ['Queens_Pawn_Game_Colle_System']
				},
				{
					slug: 'latvian-gambit',
					name: 'Latvian Gambit',
					families: ['Latvian_Gambit', 'Latvian_Gambit_Accepted']
				},
				{
					slug: 'kings-indian-attack',
					name: "King's Indian Attack",
					families: [
						'Kings_Indian_Attack',
						'Kings_Indian_Attack_with_Bf5',
						'Kings_Indian_Attack_with_e6'
					]
				},
				{
					slug: 'rapport-jobava',
					name: 'Rapport-Jobava System',
					families: ['Rapport-Jobava_System', 'Rapport-Jobava_System_with_e6']
				},
				{
					slug: 'wayward-queen-attack',
					name: 'Wayward Queen Attack',
					variations: ['Kings_Pawn_Game_Wayward_Queen_Attack']
				},
				{
					slug: 'grunfeld-defense',
					name: 'Grünfeld Defense',
					families: ['Grunfeld_Defense', 'Neo-Grunfeld_Defense']
				},
				{
					slug: 'polish-opening',
					name: 'Polish Opening',
					families: ['Polish_Opening', 'Polish_Opening_with_d5']
				}
			]
		},

		// Puzzle bertema "middlegame": satu koleksi yang mencampur semua motif, dengan jatah per level.
		middlegame: { group: 'middlegame', slug: 'middlegame', name: 'Middlegame', perLevel: 1000 },

		// Puzzle bertema "endgame": satu koleksi per jenis materi, ditentukan oleh theme endgame dari
		// Lichess, dengan jatah per level. Puzzle yang punya theme beberapa koleksi masuk ke koleksi
		// yang ditulis lebih dulu, jadi materi terberat ditulis paling atas. "rest" menampung puzzle
		// endgame tanpa theme koleksi lain (materi campuran); harus ada tepat satu.
		endgames: {
			group: 'endgame',
			list: [
				{
					slug: 'queen-rook-endgame',
					name: 'Queen and Rook Endgame',
					perLevel: 100,
					themes: ['queenRookEndgame']
				},
				{ slug: 'queen-endgame', name: 'Queen Endgame', perLevel: 100, themes: ['queenEndgame'] },
				{ slug: 'rook-endgame', name: 'Rook Endgame', perLevel: 100, themes: ['rookEndgame'] },
				{
					slug: 'bishop-endgame',
					name: 'Bishop Endgame',
					perLevel: 100,
					themes: ['bishopEndgame']
				},
				{
					slug: 'knight-endgame',
					name: 'Knight Endgame',
					perLevel: 100,
					themes: ['knightEndgame']
				},
				{ slug: 'pawn-endgame', name: 'Pawn Endgame', perLevel: 100, themes: ['pawnEndgame'] },
				{ slug: 'mixed-endgame', name: 'Mixed Endgame', perLevel: 100, themes: 'rest' }
			]
		}
	},

	// Puzzle sebuah koleksi diurut rating lalu ID, lalu dipotong per size, jadi sesi 1 berisi puzzle
	// termudah dan tiap sesi berikutnya sama atau lebih sulit. Sisa yang kurang dari minLast digabung
	// ke sesi sebelumnya. Hasil latihan merujuk sesi menurut nomornya, jadi mengubah size mengacak
	// isi sesi dan memutus riwayat.
	sessions: { size: 10, minLast: 5 },

	// Pool Puzzle Rush, dibaca dari dump yang sama.
	rush: {
		// Rentang rating seluruh pool, dipotong jadi bucket selebar bucketWidth (600-699, 700-799, ...).
		rating: { min: 600, max: 2599 },
		bucketWidth: 100,

		// Aturan per rentang rating. Rentang harus bersambung tanpa celah dan tanpa tumpang tindih,
		// menutup rating persis, dan setiap batasnya jatuh di tepi bucket. Setiap bucket berisi tepat
		// perBucket puzzle (kalau stoknya kurang, build gagal tanpa menulis data), hanya mengambil
		// puzzle yang lolos filter kualitas rentangnya, dan hanya yang punya salah satu tag panjang
		// solusi di lengths (oneMove, short, long, veryLong). veryLong tidak dipakai: terlalu panjang
		// untuk rush.
		ranges: [
			{
				rating: { min: 600, max: 999 },
				perBucket: 500,
				maxRatingDeviation: 100,
				minPopularity: 80,
				minPlays: 300,
				lengths: ['oneMove', 'short']
			},
			{
				rating: { min: 1000, max: 1999 },
				perBucket: 500,
				maxRatingDeviation: 80,
				minPopularity: 85,
				minPlays: 1000,
				lengths: ['oneMove', 'short', 'long']
			},
			{
				rating: { min: 2000, max: 2599 },
				perBucket: 500,
				maxRatingDeviation: 90,
				minPopularity: 80,
				minPlays: 500,
				lengths: ['short', 'long']
			}
		],

		// Satu tema paling banyak maxShare persen dari perBucket sebuah bucket, supaya satu motif
		// (mis. mateIn1 di bucket bawah) tidak mendominasi. Tema mate dan mateInN ikut dibatasi. Tag
		// di ignore tidak dihitung: fase, panjang solusi, hasil evaluasi, dan asal partai.
		themeCap: {
			maxShare: 25,
			ignore: [
				'opening',
				'middlegame',
				'endgame',
				'oneMove',
				'short',
				'long',
				'veryLong',
				'advantage',
				'crushing',
				'equality',
				'master',
				'masterVsMaster',
				'superGM'
			]
		},

		// Kurva tangga per mode: berapa puzzle yang diambil dari setiap bucket untuk satu run, mulai
		// dari bucket termudah. Ketiga mode wajib ada. Setiap rentang mengambil perBucket puzzle dari
		// tiap bucket di dalamnya. Rentang harus naik tanpa tumpang tindih (bucket boleh dilewati),
		// jatuh di tepi bucket di dalam rating pool, dan perBucket 1 sampai perBucket bucket itu.
		ladders: {
			blitz_3m: [
				{ rating: { min: 600, max: 999 }, perBucket: 8 },
				{ rating: { min: 1000, max: 1499 }, perBucket: 6 },
				{ rating: { min: 1500, max: 1999 }, perBucket: 4 },
				{ rating: { min: 2000, max: 2599 }, perBucket: 3 }
			],
			blitz_5m: [
				{ rating: { min: 600, max: 999 }, perBucket: 8 },
				{ rating: { min: 1000, max: 1499 }, perBucket: 6 },
				{ rating: { min: 1500, max: 1999 }, perBucket: 4 },
				{ rating: { min: 2000, max: 2599 }, perBucket: 3 }
			],
			survival: [{ rating: { min: 600, max: 2599 }, perBucket: 5 }]
		}
	}
};
