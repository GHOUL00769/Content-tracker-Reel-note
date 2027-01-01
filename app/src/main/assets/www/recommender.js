'use strict';

/**
 * ReelRecommender — Zero-API offline taste-matching engine with a curated
 * 48-entry catalog spanning Anime, Movies, Series, and worthy YouTube essays.
 */
window.ReelRecommender = (() => {
  const CATALOG = [
    // --- ANIME (12) ---
    {
      id: 'cat_anime_steinsgate',
      title: 'Steins;Gate',
      type: 'anime',
      total: 24,
      season: 1,
      genres: ['Sci-Fi', 'Thriller', 'Mystery'],
      pitch: 'A self-proclaimed mad scientist accidentally invents a way to send texts into the past with chilling consequences.',
      tags: ['Time Travel', 'Slow Burn', 'Plot Twist'],
      url: 'https://myanimelist.net/search/all?q=Steins%3BGate'
    },
    {
      id: 'cat_anime_frieren',
      title: 'Frieren: Beyond Journey\'s End',
      type: 'anime',
      total: 28,
      season: 1,
      genres: ['Fantasy', 'Drama', 'Slice of Life'],
      pitch: 'After defeating the Demon King, an immortal elf mage journeys to understand human memory and fleeting friendships.',
      tags: ['Reflective', 'Worldbuilding', 'Emotional'],
      url: 'https://myanimelist.net/search/all?q=Frieren'
    },
    {
      id: 'cat_anime_monster',
      title: 'Monster',
      type: 'anime',
      total: 74,
      season: 1,
      genres: ['Thriller', 'Mystery', 'Psychological'],
      pitch: 'A brilliant surgeon saves a young boy over a mayor, only to uncover a chilling conspiracy years later.',
      tags: ['Cat & Mouse', 'Adult Cast', 'Suspense'],
      url: 'https://myanimelist.net/search/all?q=Monster'
    },
    {
      id: 'cat_anime_vinland',
      title: 'Vinland Saga',
      type: 'anime',
      total: 48,
      season: 2,
      genres: ['Action', 'Drama', 'History'],
      pitch: 'A young warrior seeks vengeance on his father\'s killer, evolving into a powerful meditation on peace and purpose.',
      tags: ['Character Growth', 'Historical', 'Gritty'],
      url: 'https://myanimelist.net/search/all?q=Vinland%20Saga'
    },
    {
      id: 'cat_anime_cowboybebop',
      title: 'Cowboy Bebop',
      type: 'anime',
      total: 26,
      season: 1,
      genres: ['Sci-Fi', 'Action', 'Crime'],
      pitch: 'Ragtag bounty hunters drift across the solar system chasing odd jobs and running from their pasts.',
      tags: ['Jazz', 'Episodic', 'Classic'],
      url: 'https://myanimelist.net/search/all?q=Cowboy%20Bebop'
    },
    {
      id: 'cat_anime_oddtaxi',
      title: 'Odd Taxi',
      type: 'anime',
      total: 13,
      season: 1,
      genres: ['Mystery', 'Crime', 'Drama'],
      pitch: 'An eccentric walrus taxi driver\'s late-night fares tangle into a razor-sharp missing person mystery.',
      tags: ['Smart Writing', 'Compact', 'Dialogue'],
      url: 'https://myanimelist.net/search/all?q=Odd%20Taxi'
    },
    {
      id: 'cat_anime_mobpsycho',
      title: 'Mob Psycho 100',
      type: 'anime',
      total: 37,
      season: 3,
      genres: ['Action', 'Comedy', 'Slice of Life'],
      pitch: 'An overwhelmingly powerful psychic middle-schooler just wants to join the Body Improvement Club and grow up right.',
      tags: ['Heartfelt', 'Inventive Art', 'Coming of Age'],
      url: 'https://myanimelist.net/search/all?q=Mob%20Psycho%20100'
    },
    {
      id: 'cat_anime_psychopass',
      title: 'Psycho-Pass',
      type: 'anime',
      total: 22,
      season: 1,
      genres: ['Sci-Fi', 'Thriller', 'Crime'],
      pitch: 'In a city where an AI scores every citizen\'s criminal potential, a rookie inspector questions the system.',
      tags: ['Cyberpunk', 'Dystopia', 'Philosophy'],
      url: 'https://myanimelist.net/search/all?q=Psycho-Pass'
    },
    {
      id: 'cat_anime_mushishi',
      title: 'Mushishi',
      type: 'anime',
      total: 26,
      season: 1,
      genres: ['Fantasy', 'Mystery', 'Slice of Life'],
      pitch: 'A quiet traveler studies ethereal lifeforms called Mushi, solving gentle folklore mysteries in rural Japan.',
      tags: ['Atmospheric', 'Calm', 'Nature'],
      url: 'https://myanimelist.net/search/all?q=Mushishi'
    },
    {
      id: 'cat_anime_pluto',
      title: 'Pluto',
      type: 'anime',
      total: 8,
      season: 1,
      genres: ['Sci-Fi', 'Mystery', 'Thriller'],
      pitch: 'A robot detective investigates the systematic destruction of the world\'s seven greatest machines.',
      tags: ['Noir', 'AI Ethics', 'Feature Length'],
      url: 'https://myanimelist.net/search/all?q=Pluto%20anime'
    },
    {
      id: 'cat_anime_bocchitherock',
      title: 'Bocchi the Rock!',
      type: 'anime',
      total: 12,
      season: 1,
      genres: ['Comedy', 'Slice of Life', 'Music'],
      pitch: 'A painfully shy guitar prodigy gets pulled into an indie rock band and survives stage fright one gig at a time.',
      tags: ['Creative Visuals', 'Upbeat', 'Relatable'],
      url: 'https://myanimelist.net/search/all?q=Bocchi%20the%20Rock'
    },
    {
      id: 'cat_anime_parasyte',
      title: 'Parasyte: The Maxim',
      type: 'anime',
      total: 24,
      season: 1,
      genres: ['Sci-Fi', 'Thriller', 'Action'],
      pitch: 'An alien parasite takes over a teen\'s right hand, forcing an uneasy truce to survive shapeshifting predators.',
      tags: ['Pacing', 'Existential', 'Intense'],
      url: 'https://myanimelist.net/search/all?q=Parasyte%20the%20Maxim'
    },

    // --- MOVIES (12) ---
    {
      id: 'cat_movie_arrival',
      title: 'Arrival',
      type: 'movie',
      total: 1,
      season: 0,
      genres: ['Sci-Fi', 'Drama', 'Mystery'],
      pitch: 'A linguist races to decipher an alien language before global panic spirals into conflict.',
      tags: ['Thoughtful', 'Emotional', 'First Contact'],
      url: 'https://www.themoviedb.org/search?query=Arrival%202016'
    },
    {
      id: 'cat_movie_memoriesmurder',
      title: 'Memories of Murder',
      type: 'movie',
      total: 1,
      season: 0,
      genres: ['Crime', 'Thriller', 'Mystery'],
      pitch: 'Small-town detectives collide with modern forensics while hunting a baffling killer in 1980s Korea.',
      tags: ['Masterpiece', 'Dark Humor', 'Investigation'],
      url: 'https://www.themoviedb.org/search?query=Memories%20of%20Murder'
    },
    {
      id: 'cat_movie_bladerunner2049',
      title: 'Blade Runner 2049',
      type: 'movie',
      total: 1,
      season: 0,
      genres: ['Sci-Fi', 'Mystery', 'Drama'],
      pitch: 'A replicant officer uncovers a buried secret that threatens what remains of society and identity.',
      tags: ['Visuals', 'Atmospheric', 'Cyberpunk'],
      url: 'https://www.themoviedb.org/search?query=Blade%20Runner%202049'
    },
    {
      id: 'cat_movie_parasite',
      title: 'Parasite',
      type: 'movie',
      total: 1,
      season: 0,
      genres: ['Thriller', 'Drama', 'Comedy'],
      pitch: 'A sharp, darkly funny social thriller about two families intertwined inside a hillside mansion.',
      tags: ['Genre Bend', 'Tight Script', 'Satire'],
      url: 'https://www.themoviedb.org/search?query=Parasite%202019'
    },
    {
      id: 'cat_movie_exmachina',
      title: 'Ex Machina',
      type: 'movie',
      total: 1,
      season: 0,
      genres: ['Sci-Fi', 'Thriller', 'Psychological'],
      pitch: 'A programmer spends a week at a remote retreat testing the true consciousness of a humanoid AI.',
      tags: ['Chamber Drama', 'AI', 'Suspense'],
      url: 'https://www.themoviedb.org/search?query=Ex%20Machina'
    },
    {
      id: 'cat_movie_prisoners',
      title: 'Prisoners',
      type: 'movie',
      total: 1,
      season: 0,
      genres: ['Thriller', 'Crime', 'Mystery'],
      pitch: 'When two young girls vanish, a desperate father crosses moral lines while a detective follows faint clues.',
      tags: ['Tense', 'Acting', 'Rainy Noir'],
      url: 'https://www.themoviedb.org/search?query=Prisoners%202013'
    },
    {
      id: 'cat_movie_whiplash',
      title: 'Whiplash',
      type: 'movie',
      total: 1,
      season: 0,
      genres: ['Drama', 'Music', 'Thriller'],
      pitch: 'An ambitious jazz drummer pushes himself to the brink under an unforgiving conservatory instructor.',
      tags: ['Electric', 'Editing', 'Obsession'],
      url: 'https://www.themoviedb.org/search?query=Whiplash%202014'
    },
    {
      id: 'cat_movie_spiritedaway',
      title: 'Spirited Away',
      type: 'movie',
      total: 1,
      season: 0,
      genres: ['Fantasy', 'Animation', 'Drama'],
      pitch: 'A young girl stumbles into a vibrant spirit bathhouse and must work to rescue her transformed parents.',
      tags: ['Hand-Drawn', 'Wonder', 'Timeless'],
      url: 'https://www.themoviedb.org/search?query=Spirited%20Away'
    },
    {
      id: 'cat_movie_coherence',
      title: 'Coherence',
      type: 'movie',
      total: 1,
      season: 0,
      genres: ['Sci-Fi', 'Mystery', 'Thriller'],
      pitch: 'During a passing comet, friends at a dinner party realize reality has begun to quietly fracture.',
      tags: ['Low Budget Gem', 'Mind Bender', 'Puzzle'],
      url: 'https://www.themoviedb.org/search?query=Coherence%202013'
    },
    {
      id: 'cat_movie_knivesout',
      title: 'Knives Out',
      type: 'movie',
      total: 1,
      season: 0,
      genres: ['Mystery', 'Comedy', 'Crime'],
      pitch: 'A flamboyant southern detective untangles a wealthy family\'s eccentric lies after a novelist\'s sudden death.',
      tags: ['Whodunit', 'Fun Cast', 'Clever'],
      url: 'https://www.themoviedb.org/search?query=Knives%20Out'
    },
    {
      id: 'cat_movie_perfectblue',
      title: 'Perfect Blue',
      type: 'movie',
      total: 1,
      season: 0,
      genres: ['Psychological', 'Thriller', 'Animation'],
      pitch: 'A pop idol leaves her group to pursue acting, only to lose her grip between stalker paranoia and reality.',
      tags: ['Satoshi Kon', 'Tight Editing', 'Surreal'],
      url: 'https://www.themoviedb.org/search?query=Perfect%20Blue'
    },
    {
      id: 'cat_movie_freesolo',
      title: 'Free Solo',
      type: 'movie',
      total: 1,
      season: 0,
      genres: ['Documentary', 'Drama'],
      pitch: 'An intimate portrait of climber Alex Honnold preparing to scale El Capitan without a rope.',
      tags: ['True Story', 'Focus', 'Adrenaline'],
      url: 'https://www.themoviedb.org/search?query=Free%20Solo'
    },

    // --- SERIES (12) ---
    {
      id: 'cat_series_dark',
      title: 'Dark',
      type: 'series',
      total: 26,
      season: 3,
      genres: ['Sci-Fi', 'Mystery', 'Thriller'],
      pitch: 'Missing children in a misty German town expose a multi-generational time-travel conspiracy.',
      tags: ['Puzzle Box', 'Complete Story', 'Eerie'],
      url: 'https://www.themoviedb.org/search?query=Dark%202017'
    },
    {
      id: 'cat_series_severance',
      title: 'Severance',
      type: 'series',
      total: 19,
      season: 2,
      genres: ['Sci-Fi', 'Thriller', 'Mystery'],
      pitch: 'Office workers surgically split their work and personal memories until cracks start forming inside the maze.',
      tags: ['Dystopia', 'Sharp Design', 'Slow Burn'],
      url: 'https://www.themoviedb.org/search?query=Severance'
    },
    {
      id: 'cat_series_bettercallsaul',
      title: 'Better Call Saul',
      type: 'series',
      total: 63,
      season: 6,
      genres: ['Crime', 'Drama', 'Thriller'],
      pitch: 'A hustling small-time attorney slowly transforms into Albuquerque\'s sharpest criminal lawyer.',
      tags: ['Character Study', 'Cinematography', 'Masterclass'],
      url: 'https://www.themoviedb.org/search?query=Better%20Call%20Saul'
    },
    {
      id: 'cat_series_chernobyl',
      title: 'Chernobyl',
      type: 'series',
      total: 5,
      season: 1,
      genres: ['Drama', 'History', 'Thriller'],
      pitch: 'A gripping five-part dramatization of the scientists and responders confronting the 1986 reactor disaster.',
      tags: ['Miniseries', 'True Events', 'Tense'],
      url: 'https://www.themoviedb.org/search?query=Chernobyl%202019'
    },
    {
      id: 'cat_series_andor',
      title: 'Andor',
      type: 'series',
      total: 12,
      season: 1,
      genres: ['Sci-Fi', 'Thriller', 'Drama'],
      pitch: 'A grounded espionage thriller about ordinary people pushed into rebellion against an authoritarian regime.',
      tags: ['Spy Craft', 'Dialogue', 'Mature'],
      url: 'https://www.themoviedb.org/search?query=Andor'
    },
    {
      id: 'cat_series_theexpanse',
      title: 'The Expanse',
      type: 'series',
      total: 62,
      season: 6,
      genres: ['Sci-Fi', 'Mystery', 'Action'],
      pitch: 'Earth, Mars, and the Asteroid Belt sit on the brink of war when a freighter crew stumbles on alien tech.',
      tags: ['Hard Sci-Fi', 'Worldbuilding', 'Politics'],
      url: 'https://www.themoviedb.org/search?query=The%20Expanse'
    },
    {
      id: 'cat_series_truedetective',
      title: 'True Detective (S1)',
      type: 'series',
      total: 8,
      season: 1,
      genres: ['Crime', 'Mystery', 'Psychological'],
      pitch: 'Two mismatched detectives reopen a haunting Louisiana case spanning seventeen years of secrets.',
      tags: ['Noir', 'Philosophy', 'Self-Contained'],
      url: 'https://www.themoviedb.org/search?query=True%20Detective'
    },
    {
      id: 'cat_series_mrrobot',
      title: 'Mr. Robot',
      type: 'series',
      total: 45,
      season: 4,
      genres: ['Thriller', 'Psychological', 'Tech'],
      pitch: 'A brilliant, isolated cybersecurity engineer is recruited into an underground hacktivist operation.',
      tags: ['Realistic Tech', 'Twist Heavy', 'Moody'],
      url: 'https://www.themoviedb.org/search?query=Mr.%20Robot'
    },
    {
      id: 'cat_series_arcane',
      title: 'Arcane',
      type: 'series',
      total: 18,
      season: 2,
      genres: ['Fantasy', 'Animation', 'Action'],
      pitch: 'Two sisters end up on opposing sides of a simmering conflict between a gleaming city and its underbelly.',
      tags: ['Painterly Art', 'Emotional', 'Fast Paced'],
      url: 'https://www.themoviedb.org/search?query=Arcane'
    },
    {
      id: 'cat_series_thebear',
      title: 'The Bear',
      type: 'series',
      total: 28,
      season: 3,
      genres: ['Drama', 'Comedy'],
      pitch: 'A young fine-dining chef returns home to run his late brother\'s chaotic Chicago sandwich shop.',
      tags: ['High Energy', 'Teamwork', 'Short Episodes'],
      url: 'https://www.themoviedb.org/search?query=The%20Bear'
    },
    {
      id: 'cat_series_shogun',
      title: 'Shogun',
      type: 'series',
      total: 10,
      season: 1,
      genres: ['History', 'Drama', 'Action'],
      pitch: 'A shipwrecked English navigator enters a ruthless political chessboard inside feudal Japan.',
      tags: ['Epic Scale', 'Strategy', 'Craftsmanship'],
      url: 'https://www.themoviedb.org/search?query=Shogun%202024'
    },
    {
      id: 'cat_series_atlanta',
      title: 'Atlanta',
      type: 'series',
      total: 41,
      season: 4,
      genres: ['Comedy', 'Drama', 'Surreal'],
      pitch: 'Two cousins navigate the local rap scene while encountering absurd, unforgettable slice-of-life detours.',
      tags: ['Inventive', 'Sharp', 'Offbeat'],
      url: 'https://www.themoviedb.org/search?query=Atlanta'
    },

    // --- WORTHY YOUTUBE VIDEOS / CHANNELS (12) ---
    {
      id: 'cat_yt_lemmino',
      title: 'LEMMiNO — The Search For D.B. Cooper',
      type: 'youtube',
      total: 1,
      season: 0,
      genres: ['Mystery', 'Documentary', 'History'],
      pitch: 'Meticulously researched documentary-grade breakdown of aviation\'s most baffling unsolved hijacking.',
      tags: ['Video Essay', 'High Craft', 'Rewatchable'],
      url: 'https://www.youtube.com/results?search_query=LEMMiNO+DB+Cooper'
    },
    {
      id: 'cat_yt_3b1b',
      title: '3Blue1Brown — Essence of Linear Algebra',
      type: 'youtube',
      total: 16,
      season: 0,
      genres: ['Science', 'Engineering', 'Tech'],
      pitch: 'Geometric animations that make matrices, vectors, and eigenvalues click intuitively forever.',
      tags: ['Visual Math', 'Essential', 'Series'],
      url: 'https://www.youtube.com/results?search_query=3Blue1Brown+Essence+of+Linear+Algebra'
    },
    {
      id: 'cat_yt_everyaframe',
      title: 'Every Frame a Painting — Edgar Wright',
      type: 'youtube',
      total: 1,
      season: 0,
      genres: ['Cinema', 'Comedy', 'Documentary'],
      pitch: 'The iconic video essay showing how smart framing, transitions, and sound design build visual comedy.',
      tags: ['Film Study', 'Short & Sharp', 'Classic'],
      url: 'https://www.youtube.com/results?search_query=Every+Frame+a+Painting+Edgar+Wright'
    },
    {
      id: 'cat_yt_veritasium',
      title: 'Veritasium — The Most Misunderstood Concept in Physics',
      type: 'youtube',
      total: 1,
      season: 0,
      genres: ['Science', 'Philosophy'],
      pitch: 'An eye-opening exploration of entropy and why energy flows in one direction across the universe.',
      tags: ['Mind Bending', 'Deep Dive', 'Physics'],
      url: 'https://www.youtube.com/results?search_query=Veritasium+entropy+misunderstood'
    },
    {
      id: 'cat_yt_ahoy',
      title: 'Ahoy — Polybius: The Video Game That Doesn\'t Exist',
      type: 'youtube',
      total: 1,
      season: 0,
      genres: ['Mystery', 'Tech', 'History'],
      pitch: 'Sleek investigative essay tracing how an urban legend about a secret arcade cabinet was born.',
      tags: ['Narration', 'Retro Tech', 'Feature Essay'],
      url: 'https://www.youtube.com/results?search_query=Ahoy+Polybius'
    },
    {
      id: 'cat_yt_kurzgesagt',
      title: 'Kurzgesagt — The Egg (Short Story)',
      type: 'youtube',
      total: 1,
      season: 0,
      genres: ['Philosophy', 'Animation', 'Sci-Fi'],
      pitch: 'Andy Weir\'s unforgettable short story brought to life with crisp minimalist motion design.',
      tags: ['8 Minutes', 'Existential', 'Shareable'],
      url: 'https://www.youtube.com/results?search_query=Kurzgesagt+The+Egg'
    },
    {
      id: 'cat_yt_techconnect',
      title: 'Technology Connections — Dishwashers & Modern Engineering',
      type: 'youtube',
      total: 1,
      season: 0,
      genres: ['Engineering', 'Tech', 'Documentary'],
      pitch: 'Surprisingly riveting deep dives into everyday appliances and clever forgotten engineering choices.',
      tags: ['Relaxing', 'Clever', 'Practical'],
      url: 'https://www.youtube.com/results?search_query=Technology+Connections+dishwasher'
    },
    {
      id: 'cat_yt_jacobgeller',
      title: 'Jacob Geller — Fear of Big Things Underwater',
      type: 'youtube',
      total: 1,
      season: 0,
      genres: ['Philosophy', 'Psychological', 'Documentary'],
      pitch: 'Poetic essay connecting ocean mysteries, human perception, and unforgettable atmospheric games.',
      tags: ['Moody', 'Essay', 'Night Watch'],
      url: 'https://www.youtube.com/results?search_query=Jacob+Geller+Fear+of+Big+Things+Underwater'
    },
    {
      id: 'cat_yt_nexpo',
      title: 'Nexpo — Disturbing Internet Mysteries',
      type: 'youtube',
      total: 1,
      season: 0,
      genres: ['Mystery', 'Thriller', 'Tech'],
      pitch: 'Atmospheric late-night breakdowns of bizarre ARGs, abandoned sites, and online rabbit holes.',
      tags: ['Suspense', 'Dark', 'Investigation'],
      url: 'https://www.youtube.com/results?search_query=Nexpo+internet+mysteries'
    },
    {
      id: 'cat_yt_accents',
      title: 'Nerdwriter1 — How Hitchcock Builds Suspense',
      type: 'youtube',
      total: 1,
      season: 0,
      genres: ['Cinema', 'Thriller', 'History'],
      pitch: 'A tight analysis of the bomb-under-the-table principle and how editing shapes viewer anxiety.',
      tags: ['Film Craft', 'Under 10 Min', 'Smart'],
      url: 'https://www.youtube.com/results?search_query=Nerdwriter1+Hitchcock+suspense'
    },
    {
      id: 'cat_yt_defunctland',
      title: 'Defunctland — Disney\'s FastPass: A Complicated History',
      type: 'youtube',
      total: 1,
      season: 0,
      genres: ['History', 'Engineering', 'Documentary'],
      pitch: 'A feature-length simulation-backed thriller about theme park queues, economics, and human behavior.',
      tags: ['Simulation', 'Gripping', 'Long Form'],
      url: 'https://www.youtube.com/results?search_query=Defunctland+FastPass'
    },
    {
      id: 'cat_yt_adamneely',
      title: 'Adam Neely — Why Jazz Is Hard to Understand',
      type: 'youtube',
      total: 1,
      season: 0,
      genres: ['Music', 'History', 'Documentary'],
      pitch: 'Sharp music theory and cultural context showing why complex harmony feels rewarding once you hear it.',
      tags: ['Music Theory', 'Insightful', 'Energetic'],
      url: 'https://www.youtube.com/results?search_query=Adam+Neely+music+theory'
    }
  ];

  function normalizeKey(str) {
    return String(str || '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
  }

  /**
   * Builds a weighted Taste Profile from the user's Watched & Watching items
   * (plus favorites). Returns ranked genres, preferred types, and summary info.
   */
  function buildTasteProfile(userItems) {
    const genreWeights = {};
    const genreLabels = {};
    const typeWeights = { anime: 0, movie: 0, series: 0, youtube: 0 };
    const tagHints = {};

    let signalCount = 0;
    let ratedSum = 0;
    let ratedCount = 0;

    for (let i = 0; i < userItems.length; i += 1) {
      const item = userItems[i];
      if (!item) continue;

      const isWatched = item.status === 'watched';
      const isWatching = item.status === 'watching';
      const isFav = Boolean(item.isFavorite);

      if (!isWatched && !isWatching && !isFav) continue;
      if (item.status === 'dropped') continue;

      signalCount += 1;

      const ratingVal = item.rating > 0 ? item.rating : 6;
      if (item.rating > 0) {
        ratedSum += item.rating;
        ratedCount += 1;
      }

      // Disliked items (1–4) reduce weight instead of boosting
      const ratingFactor = item.rating > 0 && item.rating <= 4
        ? -0.8
        : (ratingVal / 6);

      const statusWeight = isWatched ? 1.2 : (isWatching ? 1.0 : 0.65);
      const favBonus = isFav ? 0.9 : 0;
      const rewatchBonus = Math.min(item.rewatchCount || 0, 5) * 0.35;
      const itemWeight = (statusWeight + favBonus + rewatchBonus) * ratingFactor;

      if (Object.prototype.hasOwnProperty.call(typeWeights, item.type)) {
        typeWeights[item.type] += Math.max(0, itemWeight);
      }

      const genres = Array.isArray(item.genres) ? item.genres : [];
      for (let g = 0; g < genres.length; g += 1) {
        const clean = String(genres[g]).trim();
        if (!clean) continue;
        const key = clean.toLowerCase();
        genreLabels[key] = genreLabels[key] || clean;
        genreWeights[key] = (genreWeights[key] || 0) + itemWeight;
        if (isFav && itemWeight > 0) {
          tagHints[key] = (tagHints[key] || 0) + 1;
        }
      }
    }

    const topGenres = Object.keys(genreWeights)
      .filter((k) => genreWeights[k] > 0)
      .sort((a, b) => genreWeights[b] - genreWeights[a])
      .map((k) => ({ key: k, label: genreLabels[k], score: genreWeights[k] }));

    const preferredTypes = Object.keys(typeWeights)
      .filter((t) => typeWeights[t] > 0)
      .sort((a, b) => typeWeights[b] - typeWeights[a])
      .map((t) => ({ type: t, score: typeWeights[t] }));

    return {
      signalCount,
      avgRating: ratedCount > 0 ? ratedSum / ratedCount : 0,
      genreWeights,
      genreLabels,
      typeWeights,
      tagHints,
      topGenres,
      preferredTypes
    };
  }

  function formatTypeLabel(type) {
    if (type === 'anime') return 'Anime';
    if (type === 'movie') return 'Movie';
    if (type === 'series') return 'Series';
    if (type === 'youtube') return 'YouTube';
    return 'Media';
  }

  /**
   * Ranks curated catalog entries against the user's Taste Profile, excluding
   * already-tracked titles and dismissed IDs.
   */
  function getRecommendations(userItems, dismissedIds, filterType) {
    const profile = buildTasteProfile(userItems || []);
    const existingKeys = new Set();
    const existingUrls = new Set();

    for (let i = 0; i < (userItems || []).length; i += 1) {
      const it = userItems[i];
      if (!it) continue;
      existingKeys.add(normalizeKey(it.title));
      if (it.url) existingUrls.add(it.url.toLowerCase());
    }

    const dismissed = dismissedIds instanceof Set ? dismissedIds : new Set();
    const results = [];

    const maxGenreScore = profile.topGenres.length > 0 ? profile.topGenres[0].score : 1;
    const maxTypeScore = profile.preferredTypes.length > 0 ? profile.preferredTypes[0].score : 1;

    for (let i = 0; i < CATALOG.length; i += 1) {
      const entry = CATALOG[i];
      if (dismissed.has(entry.id)) continue;
      if (filterType && filterType !== 'all' && entry.type !== filterType) continue;

      const normTitle = normalizeKey(entry.title);
      if (existingKeys.has(normTitle)) continue;
      if (entry.url && existingUrls.has(entry.url.toLowerCase())) continue;

      let score = 0;
      const matchedGenres = [];

      if (profile.signalCount > 0) {
        for (let g = 0; g < entry.genres.length; g += 1) {
          const gLabel = entry.genres[g];
          const gKey = gLabel.toLowerCase();
          const w = profile.genreWeights[gKey] || 0;
          if (w > 0) {
            score += (w / maxGenreScore) * 35;
            matchedGenres.push({ label: gLabel, weight: w });
          } else if (w < 0) {
            score += w * 10;
          }
        }

        const tScore = profile.typeWeights[entry.type] || 0;
        if (tScore > 0) {
          score += (tScore / maxTypeScore) * 20;
        }
      }

      // Deterministic gentle tie-breaker based on position
      score += (CATALOG.length - i) * 0.05;

      matchedGenres.sort((a, b) => b.weight - a.weight);

      let reason = '';
      if (profile.signalCount === 0) {
        reason = 'Essential pick • ' + entry.genres.slice(0, 2).join(' & ');
      } else if (matchedGenres.length >= 2) {
        reason = 'Matches ' + matchedGenres[0].label + ' & ' + matchedGenres[1].label + ' • ' + formatTypeLabel(entry.type);
      } else if (matchedGenres.length === 1) {
        reason = 'Matches your love for ' + matchedGenres[0].label + ' • ' + formatTypeLabel(entry.type);
      } else if ((profile.typeWeights[entry.type] || 0) > 0) {
        reason = 'More great ' + formatTypeLabel(entry.type) + ' to explore';
      } else {
        reason = 'Broaden your taste • ' + entry.genres[0];
      }

      results.push({
        entry,
        score,
        matchedGenres: matchedGenres.map((m) => m.label),
        reason
      });
    }

    results.sort((a, b) => b.score - a.score);

    return {
      profile,
      recommendations: results
    };
  }

  function buildSearchOnlineLinks(query, type) {
    const q = String(query || '').trim() || 'top rated sci-fi thriller';
    const encoded = encodeURIComponent(q);
    const links = [
      { label: 'YouTube', url: `https://www.youtube.com/results?search_query=${encoded}` },
      { label: 'MyAnimeList', url: `https://myanimelist.net/search/all?q=${encoded}` },
      { label: 'TMDB', url: `https://www.themoviedb.org/search?query=${encoded}` }
    ];
    if (type === 'anime') {
      return [links[1], links[0], links[2]];
    }
    if (type === 'youtube') {
      return [links[0], links[2], links[1]];
    }
    return [links[2], links[1], links[0]];
  }

  return {
    CATALOG,
    buildTasteProfile,
    getRecommendations,
    buildSearchOnlineLinks
  };
})();
