// =====================================================================
// Categriddies ideas
//
// Examples for each topic, shown when Suggestions is switched on and a player
// taps "Need an idea?". The key must match the topic's name in topics.js exactly.
// Pick things most people know, spread across the scales (good and bad, big
// and small, old and new) so there's an idea for every corner of the grid.
// =====================================================================

const IDEAS = {
  /* ---------------- Movies & TV ---------------- */
  "Movies": ["Titanic","The Lion King","Shrek","Jaws","The Notebook","Inception","Home Alone","Mean Girls","The Avengers","Finding Nemo","Jurassic Park","Twilight","The Godfather","Elf","Barbie","Star Wars","Toy Story","Paranormal Activity"],
  "TV Shows": ["Friends","The Office","Game of Thrones","Breaking Bad","Stranger Things","SpongeBob","The Simpsons","Grey’s Anatomy","Love Island","Squid Game","Seinfeld","Bluey","Wednesday","The Bachelor","Lost","Gilmore Girls"],
  "Sitcom Characters": ["Michael Scott","Dwight Schrute","Joey Tribbiani","Phoebe Buffay","Ross Geller","Ron Swanson","Leslie Knope","Sheldon Cooper","Jim Halpert","Kramer","Phil Dunphy","Barney Stinson","Jake Peralta","Kevin Malone","Chandler Bing","Gloria Pritchett"],
  "Horror Movie Killers": ["Freddy Krueger","Jason Voorhees","Michael Myers","Chucky","Ghostface","Pennywise","Leatherface","Jigsaw","Annabelle","Hannibal Lecter","M3GAN","Samara","The Babadook","Pinhead","Norman Bates"],
  "Reality TV": ["Love Island","The Bachelor","Survivor","Big Brother","The Kardashians","Jersey Shore","Shark Tank","The Great British Bake Off","Queer Eye","Dance Moms","Love Is Blind","Kitchen Nightmares","The Real Housewives","Toddlers & Tiaras","Hell’s Kitchen","The Amazing Race"],
  "Movie Couples": ["Jack & Rose","Noah & Allie","Shrek & Fiona","Edward & Bella","Han & Leia","Carl & Ellie","Harry & Sally","Ross & Rachel","Danny & Sandy","Mr. & Mrs. Smith","Romeo & Juliet","Westley & Buttercup","Johnny & Baby","Barbie & Ken","Joker & Harley Quinn"],
  "Movie Sidekicks": ["Donkey","Samwise","Chewbacca","Olaf","Dory","Robin","Ron Weasley","Jar Jar Binks","Goose","Timon & Pumbaa","Mushu","Dobby","R2-D2","Scrat","Luigi","Gollum"],

  /* ---------------- Disney & Animation ---------------- */
  "Disney Villains": ["Scar","Ursula","Maleficent","Jafar","Cruella de Vil","Gaston","Hades","Mother Gothel","Captain Hook","Dr. Facilier","Yzma","Shere Khan","The Evil Queen","Hans","Lady Tremaine","Syndrome"],
  "Disney Princesses": ["Cinderella","Ariel","Belle","Jasmine","Mulan","Moana","Rapunzel","Elsa","Anna","Snow White","Tiana","Pocahontas","Merida","Aurora","Raya"],
  "Animated Sidekicks": ["Olaf","Mushu","Sebastian","Abu","Pascal","Genie","Dory","Timon","Pumbaa","Hei Hei","Donkey","Flounder","Iago","Baymax","Gus Gus","Sven"],
  "Pixar Movies": ["Toy Story","Up","Finding Nemo","Inside Out","Coco","Cars","WALL-E","The Incredibles","Ratatouille","Monsters, Inc.","Brave","Soul","Turning Red","A Bug’s Life","Luca","Elemental"],
  "Cartoon Shows": ["SpongeBob","The Simpsons","Scooby-Doo","Rugrats","Phineas and Ferb","Adventure Time","Family Guy","Bluey","Peppa Pig","Tom and Jerry","Avatar: The Last Airbender","Looney Tunes","Rick and Morty","Pokémon","Dora the Explorer","Gravity Falls"],
  "Animated Movie Songs": ["Let It Go","Hakuna Matata","Under the Sea","A Whole New World","How Far I’ll Go","We Don’t Talk About Bruno","Circle of Life","You’ve Got a Friend in Me","Be Our Guest","Part of Your World","Into the Unknown","I’ll Make a Man Out of You","Remember Me","Friend Like Me","Kiss the Girl","Poor Unfortunate Souls"],

  /* ---------------- Heroes & Villains ---------------- */
  "Superheroes": ["Spider-Man","Batman","Superman","Wonder Woman","Iron Man","Hulk","Thor","Aquaman","Ant-Man","Black Panther","Captain America","Deadpool","The Flash","Hawkeye","Groot","Captain Marvel"],
  "Supervillains": ["The Joker","Thanos","Darth Vader","Lex Luthor","Loki","Magneto","Green Goblin","Doctor Doom","Voldemort","Catwoman","Venom","Bane","Ultron","Dr. Evil","Penguin","The Riddler"],
  "Superpowers": ["Flying","Invisibility","Teleportation","Mind reading","Super strength","Time travel","Talking to animals","Shapeshifting","Super speed","Healing","X-ray vision","Breathing underwater","Freezing time","Never needing sleep","Controlling weather","Making plants grow"],
  "Video Game Bosses": ["Bowser","Ganon","Dr. Robotnik","Sephiroth","The Ender Dragon","King Dedede","Mother Brain","Dracula","GLaDOS","Wither","M. Bison","Ridley","Andross","Handsome Jack","The Lich King"],
  "Wizards & Witches": ["Gandalf","Dumbledore","Harry Potter","Hermione","Voldemort","Merlin","Doctor Strange","Elphaba","Glinda","Sabrina","The Wicked Witch","Saruman","Snape","Mickey (Sorcerer’s Apprentice)","Winifred Sanderson","Howl"],
  "Movie Robots & AI": ["WALL-E","R2-D2","C-3PO","The Terminator","Baymax","HAL 9000","Optimus Prime","M3GAN","Iron Giant","EVE","Ultron","Johnny 5","Bumblebee","Data","Skynet","Robby the Robot"],

  /* ---------------- Food & Drink ---------------- */
  "Foods": ["Pizza","Sushi","Tacos","Salad","Spaghetti","Cereal","Oysters","Hot dogs","Curry","Pancakes","Lasagna","Chicken nuggets","Brussels sprouts","Steak","Ramen","Escargot"],
  "Snacks & Candy": ["Doritos","Skittles","Popcorn","Gummy bears","Oreos","Pretzels","Black licorice","Peanut M&Ms","Pringles","Sour Patch Kids","Kit Kat","Rice cakes","Cheetos","Candy corn","Trail mix","Hot Cheetos"],
  "Fast Food": ["McDonald’s fries","Big Mac","Chick-fil-A nuggets","Taco Bell","Wendy’s Frosty","Subway","KFC","Popeyes","In-N-Out","Domino’s","Arby’s","Sonic","Burger King Whopper","Panda Express","Dunkin’","White Castle"],
  "Cursed Food Combos": ["Pineapple on pizza","Fries in a milkshake","Pickles and ice cream","Peanut butter and pickles","Ketchup on mac and cheese","Ranch on everything","Oreos and orange juice","Cereal with water","Mayo on fries","Hot sauce on ice cream","Popcorn with M&Ms","Apple pie with cheddar","Chips in a sandwich","Ketchup on eggs","Mustard on watermelon"],
  "Desserts": ["Chocolate cake","Ice cream","Apple pie","Tiramisu","Cheesecake","Brownies","Fruitcake","Crème brûlée","Cupcakes","Jell-O","Churros","Macarons","Banana split","Baked Alaska","S’mores","Donuts"],
  "Breakfast Foods": ["Pancakes","Waffles","Cereal","Oatmeal","Eggs Benedict","Bacon","Avocado toast","Pop-Tarts","Yogurt parfait","Breakfast burrito","French toast","Grapefruit","Biscuits and gravy","Smoothie","Toast","Cinnamon roll"],
  "Pizza Toppings": ["Pepperoni","Pineapple","Anchovies","Mushrooms","Extra cheese","Jalapeños","Olives","Sausage","Bacon","Truffle","Onions","Ham","Barbecue chicken","Spinach","Ranch","Mac and cheese"],
  "Drinks": ["Coffee","Water","Orange juice","Energy drink","Hot chocolate","Lemonade","Milk","Kombucha","Soda","Green tea","Apple juice","Espresso","Smoothie","Sparkling water","Chocolate milk","Root beer"],
  "Restaurant Chains": ["Olive Garden","Applebee’s","Cheesecake Factory","Waffle House","Denny’s","Chipotle","Starbucks","Red Lobster","IHOP","Texas Roadhouse","Panera","Buffalo Wild Wings","Outback","Chili’s","Benihana","Hooters"],

  /* ---------------- Music & Pop Culture ---------------- */
  "Songs": ["Happy Birthday","Bohemian Rhapsody","Baby Shark","Uptown Funk","Hey Jude","Macarena","Shake It Off","My Heart Will Go On","Mr. Brightside","Despacito","Thriller","Wonderwall","Never Gonna Give You Up","YMCA","Old Town Road","Hallelujah"],
  "Singers & Bands": ["Taylor Swift","The Beatles","Beyoncé","Nickelback","BTS","Elvis","Adele","Justin Bieber","Queen","Drake","ABBA","Coldplay","Billy Joel","Bad Bunny","Kiss","Michael Jackson"],
  "Celebrities": ["Dwayne Johnson","Oprah","Kim Kardashian","Keanu Reeves","Tom Hanks","Zendaya","Gordon Ramsay","Ryan Reynolds","Jennifer Lopez","Snoop Dogg","MrBeast","Paris Hilton","Morgan Freeman","Kanye West","Dolly Parton","Elon Musk"],
  "Famous Duos": ["Peanut butter & jelly","Batman & Robin","Mario & Luigi","SpongeBob & Patrick","Tom & Jerry","Sonny & Cher","Bert & Ernie","Simon & Garfunkel","Sherlock & Watson","Thelma & Louise","Key & Peele","Beyoncé & Jay-Z","Mike & Sulley","Timon & Pumbaa","Bonnie & Clyde","Kenan & Kel"],
  "Internet Trends": ["The Ice Bucket Challenge","Planking","The Harlem Shake","Fidget spinners","Rickrolling","The Tide Pod Challenge","Gangnam Style","The mannequin challenge","Wordle","Dabbing","Flossing","Grumpy Cat","The bottle flip","Sourdough baking","Distracted Boyfriend","Unboxing videos"],

  /* ---------------- Games & Internet ---------------- */
  "Video Games": ["Minecraft","Fortnite","Tetris","Mario Kart","Call of Duty","Animal Crossing","Pac-Man","Dark Souls","The Sims","Among Us","Grand Theft Auto","Candy Crush","Pokémon","Zelda","Flappy Bird","Roblox"],
  "Board & Card Games": ["Monopoly","Chess","Uno","Scrabble","Candy Land","Risk","Clue","Jenga","Catan","Twister","Poker","Go Fish","Cards Against Humanity","Operation","Battleship","Exploding Kittens"],
  "Apps & Websites": ["TikTok","Instagram","Google Maps","Facebook","YouTube","LinkedIn","Duolingo","Snapchat","Wikipedia","Amazon","Netflix","Spotify","Zoom","Tinder","Pinterest","Weather app"],
  "Texting Habits": ["Replying “k”","Leaving people on read","Voice memos","Way too many emojis","Typing in ALL CAPS","Double texting","Sending memes instead of words","Replying days later","“lol” after everything","Paragraph texts","Never using punctuation","Thumbs-up reactions","Texting “call me” and not answering","Sending 10 short texts in a row","Ending with a period."],

  /* ---------------- Everyday Life ---------------- */
  "Jobs": ["Astronaut","Teacher","Lawyer","Dentist","Lumberjack","Influencer","Garbage collector","Brain surgeon","Mall Santa","Firefighter","Accountant","Chef","Zookeeper","Stunt double","Librarian","Pro gamer"],
  "Household Objects": ["Toaster","Remote control","Couch","Spoon","Vacuum","Lamp","Junk drawer","Blender","Plunger","Toothbrush","TV","Pillow","Scissors","Smoke detector","Microwave","Chandelier"],
  "Excuses for Being Late": ["Traffic","My alarm didn’t go off","My dog ate my keys","I got abducted by aliens","The train was delayed","I was helping a stranger","I locked myself out","My car wouldn’t start","I fell back asleep","There was a parade","I got lost","My phone died","Flat tire","I had a wardrobe crisis","I saw a celebrity"],
  "Pet Peeves": ["Loud chewing","Slow walkers","Leaving dishes in the sink","People who are late","Reply-all emails","Seat kicking","Speakerphone in public","Not using a turn signal","Leaving one square of toilet paper","Interrupting","Wet socks","Pen clicking","Spoilers","Cutting in line","Loud phone calls"],
  "Ways to Spend a Saturday": ["Sleeping in","Hiking","Binge-watching TV","Brunch with friends","Cleaning the house","Theme park","Road trip","Video games all day","Yard work","Going to a concert","Reading a book","Shopping","Spa day","Karaoke night","Farmers market","Escape room"],
  "Places to Visit": ["Paris","Disney World","The Grand Canyon","Antarctica","Las Vegas","Tokyo","Iceland","The Bahamas","New York City","The Sahara","Rome","Your hometown","Machu Picchu","Times Square","Hawaii","A local mall"],
  "School Subjects": ["Math","Gym","Art","History","Chemistry","Music","Spanish","Calculus","English","Biology","Home economics","Physics","Recess","Geography","Computer science","Philosophy"],

  /* ---------------- Party & Dating ---------------- */
  "Dating Red Flags": ["Rude to the waiter","Still talks to their ex","No friends","Always on their phone","Bad tipper","Talks only about themselves","Doesn’t like dogs","Splits the bill to the penny","Has a shrine to their ex","Never says sorry","Mom does their laundry","Late every time","Hates music","Too many cats","Says “I’m not like other people”"],
  "First Date Ideas": ["Coffee","Dinner and a movie","Mini golf","Bowling","Picnic in the park","Skydiving","Museum","Karaoke","Cooking class","Escape room","Fast food","Hiking","Concert","Arcade","Zoo","Ice skating"],
  "Things at a Party": ["Karaoke machine","A piñata","Someone’s guitar","Bean dip","A DJ","Board games","A bounce house","Beer pong","Glow sticks","A cake","A photo booth","Confetti cannon","Someone’s ex","A dog","Party hats","A fog machine"],
  "Bad Gifts": ["Socks","A fruitcake","A gym membership","A used candle","A self-help book","Fake flowers","Expired gift card","A mop","A portrait of the giver","Scented soap","A random mug","A pet rock","Nothing","A coupon for a hug","A regifted sweater","Dental floss"],
  "Wedding Moments": ["The first kiss","The first dance","Speeches","Cake cutting","Bouquet toss","Someone objecting","Groom crying","Flower girl meltdown","Dad dancing","Open bar","The Cha-Cha Slide","Ring bearer drops the ring","Rain on the ceremony","Surprise proposal at the wedding","Drunk uncle speech","Fireworks"],

  /* ---------------- Animals & Nature ---------------- */
  "Animals": ["Dog","Cat","Shark","Sloth","Goldfish","Lion","Octopus","Pigeon","Elephant","Snake","Penguin","Raccoon","Cheetah","Hamster","Crow","Blue whale"],
  "Mythical Creatures": ["Dragon","Unicorn","Mermaid","Bigfoot","Vampire","Werewolf","Phoenix","Loch Ness Monster","Fairy","Kraken","Griffin","Medusa","Leprechaun","Centaur","Yeti","Goblin"],
  "Weather & Nature": ["Rainbow","Tornado","Snow day","Thunderstorm","Sunset","Fog","Heat wave","Hail","Northern lights","Volcano","Earthquake","Light drizzle","Blizzard","Hurricane","Spring breeze","Lightning"],
};

// up to n random ideas for a topic, skipping any in `avoid`
function ideasFor(topicName, n=6, avoid=[]){
  const list = (IDEAS[topicName] || []).filter((v, i, a) => a.indexOf(v) === i);
  const pool = list.filter(x => !avoid.includes(x));
  const src = pool.length >= n ? pool : list;
  const out = src.slice();
  for (let i = out.length - 1; i > 0; i--){ const j = Math.floor(Math.random() * (i + 1)); [out[i], out[j]] = [out[j], out[i]]; }
  return out.slice(0, n);
}
