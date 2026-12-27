// Public content for app.fursday.in: Gurgaon service pages, the host page and guides.
// Built into static HTML by scripts/build-content-pages.js.
// Rules: only say what the app does today (no insurance, no background-check, no income
// claims), "host" and "walker" never "sitter" for people, no payment promises while parents
// still pay hosts directly in the launch phase. Guides are general information, not vet advice.
// Section shape: { h, p: [paragraphs], ul: [bullets], ol: [steps] }.

const TRUST = {
  h: 'What Fursday builds into every booking',
  ul: [
    'A free meet and greet: meet the host with your pet before you book.',
    'A 4-digit code that you give the host when the job starts and again at the hand-back, so you always know who has your pet.',
    'Messages with the host inside the app, kept in one place.',
    'Report and block buttons on chats and profiles, and a team that reads every report.',
    'Hosts set their own prices, and you see the price for your dates before you send a request.',
    'A blue Fursday Verified tick on a profile once our team has visited the host and confirmed the home or the person.',
    'Hindi and English, on the web or as an app on your phone home screen.',
  ],
};

const SERVICES = [
  {
    slug: 'pet-boarding',
    title: 'Home pet boarding in Gurgaon',
    metaTitle: 'Home pet boarding in Gurgaon | Fursday',
    description: 'Boarding for dogs and cats in a host\'s own home in Gurgaon. Meet the host first, for free. Hindi and English.',
    intro: 'Fursday connects pet parents in Gurgaon with independent hosts who look after pets in their own homes. You can read the host\'s profile, see their home and reviews, message them, and meet them with your pet before you book anything.',
    sections: [
      { h: 'How home boarding works', ol: [
        'Add your pet\'s profile: age, size, routine, food and any health notes.',
        'Look through hosts near you. Each profile shows the home, the services, reviews and what the host does on a normal day.',
        'Message a host with questions, or book a free meet and greet.',
        'Send a booking request for your dates. The host accepts or suggests another time.',
        'At drop-off you give the host your 4-digit code, and you give it again at pick-up.',
        'During the stay the host can post photo and mood updates, which you see on your booking.',
      ] },
      { h: 'What to look for in a host', p: ['Every home is different, so ask. Good questions are about space, routine and what happens when something goes wrong.'], ul: [
        'Does the home have a balcony, a garden or a lift, and how is it made safe?',
        'Will your pet be alone at any time of day?',
        'Are there other pets or children in the home?',
        'How often will you get updates?',
        'Which vet would the host use in an emergency?',
      ] },
      TRUST,
      { h: 'Prices', p: ['Hosts set their own nightly price. It varies with the home, the size of your pet and the season. You see the price for your dates before you send a request, and the cancellation policy is shown before you confirm.'] },
    ],
    faqs: [
      ['Can I meet the host before I book?', 'Yes. A meet and greet is free. You can ask for one on the host\'s profile and agree a time by message.'],
      ['Which pets do hosts take?', 'Each host lists the pets they look after on their profile. If you have a cat, a puppy, a senior pet or more than one pet, ask in a message before you book.'],
      ['What happens if my pet is unwell during the stay?', 'Put your vet\'s details and an emergency contact on your pet\'s profile and give them to the host at drop-off. Ask the host about their emergency plan before you book.'],
      ['How do I pay?', 'The payment options are shown when you book, before you commit to anything.'],
      ['What if I have to cancel?', 'The cancellation policy is shown on the booking screen before you confirm.'],
      ['Which areas do you cover?', 'We are starting in Gurgaon. Hosts in nearby parts of Delhi NCR and Pune are added as they join.'],
    ],
  },
  {
    slug: 'dog-walking',
    title: 'Dog walking in Gurgaon',
    metaTitle: 'Dog walking in Gurgaon | Fursday',
    description: '30 and 60 minute dog walks with local walkers in Gurgaon. Meet the walker first. Start and finish codes on every walk.',
    intro: 'Book a 30 or 60 minute walk with a local walker, once or as a weekly plan. You choose the walker, you see their profile and reviews, and every walk starts and ends with your 4-digit code.',
    sections: [
      { h: 'How a walk is booked', ol: [
        'Pick your pet, the day and the time slot.',
        'Choose a walker from the list. Walkers near you are shown first.',
        'Send the request. The walker accepts or suggests another time.',
        'On the day, give the walker your 4-digit code to start the walk, and again when your pet is handed back.',
      ] },
      { h: 'Walking in Gurgaon heat', p: ['In summer the pavement can be too hot for paws by mid-morning. Early morning and after sunset are usually kinder to your pet. When the weather is hot, Fursday shows a heat advisory while you book, and you can ask the walker to keep the walk short and shaded.'] },
      { h: 'Tell your walker', ul: [
        'If your pet pulls on the lead, or is nervous around other dogs, bikes or children.',
        'Whether they come back when called.',
        'Any health issue, such as a sore joint or a skin allergy.',
        'Where the lead, bags and water are kept.',
      ] },
      TRUST,
    ],
    faqs: [
      ['Can I choose the same walker every time?', 'Yes. Book the same walker again from your past bookings, or set up a weekly plan.'],
      ['Can I meet the walker first?', 'Yes. A meet and greet is free.'],
      ['What if it is too hot or raining?', 'Message the walker. You can reschedule from the booking, and the cancellation policy is shown before you confirm.'],
      ['Will I know the walk really happened?', 'Walks start and finish with your 4-digit code, and walkers can add photos to the booking.'],
    ],
  },
  {
    slug: 'pet-daycare',
    title: 'Pet daycare in Gurgaon',
    metaTitle: 'Pet daycare in Gurgaon | Fursday',
    description: 'Daytime pet care in a host\'s home in Gurgaon, for working days. Meet the host first. Hindi and English.',
    intro: 'Daycare is for the days you are at work. You drop your pet at a host\'s home in the morning and pick them up in the evening. The host looks after food, water, breaks and rest, in a home instead of a kennel.',
    sections: [
      { h: 'A normal daycare day', ol: [
        'Drop-off: you give the host your 4-digit code and share your pet\'s food, routine and anything to watch for.',
        'During the day the host can post photos and updates on your booking.',
        'Pick-up: you give the code again and take your pet home.',
      ] },
      { h: 'Is daycare right for your pet?', p: ['Most pets enjoy a calm home. Some find a new place stressful at first. Try a short first day, and use the free meet and greet so your pet can sniff around before the first full day.'] },
      TRUST,
    ],
    faqs: [
      ['How long is a daycare day?', 'The host lists the hours they offer. You agree the drop-off and pick-up time in the booking.'],
      ['Can I book daycare every weekday?', 'Yes. Ask the host in a message and book each day, or set up a weekly plan if the host offers it.'],
      ['Can I see where my pet will spend the day?', 'Host profiles show home photos and details. You can also see the home at the meet and greet.'],
    ],
  },
  {
    slug: 'pet-sitting',
    title: 'Pet sitting and drop-in visits in Gurgaon',
    metaTitle: 'Pet sitting and drop-in visits in Gurgaon | Fursday',
    description: 'Drop-in visits and house sitting in your own home in Gurgaon, while you travel. Meet the host first.',
    intro: 'If your pet is happiest at home, a host can visit for feeding, a walk and company, or stay at your home while you are away. You meet the host first and agree the routine in writing in the booking.',
    sections: [
      { h: 'Two ways to do it', ul: [
        'Drop-in visit: a short visit for food, water, a toilet break, play and a photo update.',
        'House sitting: the host stays in your home for the nights you are away.',
      ] },
      { h: 'Before you hand over your keys', ul: [
        'Meet the host at your home with your pet. It is free and takes 20 minutes.',
        'Tell your security guard or your society office who will visit, and when.',
        'Leave written notes: food amounts, medicines, the vet\'s number and an emergency contact.',
        'Agree how often you want a photo or message.',
      ] },
      TRUST,
    ],
    faqs: [
      ['Does the host get a copy of my keys?', 'That is between you and the host. Many parents prefer to hand over keys at the meet and greet and take them back after the last visit.'],
      ['Can the host stay overnight?', 'Yes, that is house sitting. Choose house sitting on the host\'s profile and pick the nights.'],
      ['What if I come home early?', 'Message the host and change the booking. The cancellation policy is shown before you confirm.'],
    ],
  },
];

const HOST_PAGE = {
  slug: 'become-a-host',
  title: 'Become a pet host with Fursday in Gurgaon',
  metaTitle: 'Become a pet host in Gurgaon | Fursday',
  description: 'Look after pets in your own home, or walk them, on your own schedule. Set your own prices. Apply on Fursday.',
  intro: 'Fursday is for people who love animals and want to look after other people\'s pets: in their own home, as a walker, or on drop-in visits. You decide which services to offer, your prices and the days you are free.',
  sections: [
    { h: 'What you can offer', ul: [
      'Home boarding and daycare, in your own home.',
      'Walks of 30 or 60 minutes.',
      'Drop-in visits and house sitting at the pet parent\'s home.',
    ] },
    { h: 'How it works', ol: [
      'Open app.fursday.in, sign in with your email and choose "Offer pet care".',
      'Tell us about yourself and your home, add photos, set your services and prices, and choose the days you are free.',
      'Add your ID details and your UPI ID for payouts. Hosts are asked for a government ID, and our team reviews every application before a profile goes live.',
      'Once approved, pet parents can find you, message you and book a free meet and greet.',
      'You accept or decline each request. You can pause bookings whenever you need a break, and block days on your calendar.',
    ] },
    { h: 'What we ask of hosts', ul: [
      'A clear profile photo and a short note about you.',
      'Honest details about your home, other pets and the hours you are at home.',
      'Check your building or society rules before you host a guest pet.',
      'Update parents during a stay, and follow the start and finish codes at hand-over.',
      'Treat every pet kindly. Harsh or painful handling is not allowed.',
    ] },
    { h: 'Launch hosts', p: ['The first hosts to join get launch benefits and a Founding Host badge. The details are shown when you apply.'] },
    { h: 'Badges and a Fursday Verified tick', p: ['As you complete bookings and earn good reviews you collect badges on your profile. A blue Fursday Verified tick is given after our team has visited and confirmed a host.'] },
  ],
  faqs: [
    ['Do I need experience?', 'It helps, but you can start with a simple profile that says honestly what you have done with pets so far. Parents read this before they message you.'],
    ['Do I set my own prices?', 'Yes. You set a price for each service and can change it later.'],
    ['Do I need to be home all day to host?', 'You decide the hours and days you offer. Parents see them on your profile, so be realistic.'],
    ['Is it only for people with a house?', 'No. Walking and drop-in visits need no home of your own. Many hosts in flats do boarding too; check your society\'s rules first.'],
  ],
};

const GUIDES = [
  {
    slug: 'how-to-choose-a-pet-host',
    title: 'How to choose a pet host: 10 questions to ask',
    description: 'Ten questions to ask before you leave your pet with someone, and what a good answer sounds like.',
    sections: [
      { p: ['Choosing someone to care for your pet is a big decision. Reviews and photos help, but a short conversation tells you more. Here are ten questions, and what to listen for.'] },
      { h: 'The questions', ol: [
        'What does a normal day look like for the pets you look after? A good host describes walks, meals, rest and play without having to think long.',
        'Will my pet ever be alone? Short gaps may be fine. Long gaps need a plan.',
        'Do you have other pets? Ask how they are introduced and kept apart if needed.',
        'What is your home like? Listen for how balconies, doors and gates are made safe.',
        'How will you keep me updated, and how often? Agree this before you book.',
        'Which vet would you take my pet to? A host with a plan answers straight away.',
        'What do you do if my pet will not eat, or seems unwell? You want a calm, specific answer.',
        'How do you handle a pet that is anxious or pulls on the lead? Look for patience, not punishment.',
        'Can we do a meet and greet first? A good host says yes. On Fursday it is free.',
        'What do you need from me? Hosts who ask about food, medicines and routine care about the details.',
      ] },
      { h: 'Trust your instincts', p: ['If answers are vague or you feel rushed, choose another host. There are other hosts, and it is fine to say no.'] },
    ],
    related: ['meet-and-greet-checklist', 'first-boarding-stay-checklist'],
  },
  {
    slug: 'first-boarding-stay-checklist',
    title: 'Getting your pet ready for a first boarding stay',
    description: 'A simple plan for the two weeks before a first stay, so the first night is calmer for everyone.',
    sections: [
      { p: ['A first stay away from home is easier when your pet has already met the host and knows the routine. You do not need to do much, but a little preparation helps.'] },
      { h: 'Two weeks before', ul: [
        'Book a meet and greet and let your pet sniff around the home.',
        'Check your pet\'s vaccination record is up to date, and ask your vet if anything is due.',
        'Keep tick and flea protection current.',
      ] },
      { h: 'One week before', ul: [
        'Try a short daycare day or a few hours at the host\'s home if you can.',
        'Write down food amounts, meal times, medicines and anything your pet fears.',
        'Add your vet and an emergency contact to your pet\'s profile.',
      ] },
      { h: 'The day of the stay', ul: [
        'Take a good walk first, so your pet arrives a little tired.',
        'Bring the usual food, a familiar blanket or toy, and the care notes.',
        'Say goodbye calmly and keep it short. A long, tearful goodbye can unsettle your pet.',
        'Give the host your 4-digit code at hand-over.',
      ] },
    ],
    related: ['what-to-pack-for-pet-boarding', 'separation-anxiety-and-boarding'],
  },
  {
    slug: 'what-to-pack-for-pet-boarding',
    title: 'What to pack for your pet\'s boarding stay',
    description: 'A packing list for a boarding stay, with notes to leave for the host.',
    sections: [
      { p: ['Pack for the number of days plus one extra day, in case you are delayed.'] },
      { h: 'Essentials', ul: [
        'Your pet\'s usual food, measured per meal. Changing food during a stay can upset the stomach.',
        'Any medicines, with written dose and time.',
        'Collar with an ID tag that has your phone number, and a spare lead.',
        'A bowl or travel bowl if your pet is fussy.',
        'A copy of the vaccination record.',
      ] },
      { h: 'For comfort', ul: [
        'A blanket or bed that smells like home.',
        'One or two favourite toys.',
        'Treats the host may use, or a note on what is not allowed.',
      ] },
      { h: 'A care sheet for the host', p: ['One page is enough: feeding times and amounts, toilet routine, favourite games, things that scare your pet, medicines, your vet\'s name and number, and an emergency contact other than you.'] },
    ],
    related: ['first-boarding-stay-checklist', 'vaccination-records-before-boarding'],
  },
  {
    slug: 'meet-and-greet-checklist',
    title: 'Meet and greet: what to look for in 20 minutes',
    description: 'What to watch for at a first meeting with a pet host, for you and for your pet.',
    sections: [
      { p: ['A meet and greet is the best check you have. It takes about twenty minutes. On Fursday it is free, so use it.'] },
      { h: 'Watch your pet', ul: [
        'Does your pet approach the host, or hide?',
        'Is the host patient, getting down to your pet\'s level and letting them come over?',
        'How does your pet behave once they have explored the home?',
      ] },
      { h: 'Look at the home', ul: [
        'Are balconies, windows and the front door safe for a curious pet?',
        'Is there a clean, quiet place for your pet to rest?',
        'Is there somewhere for water and food, and for toilet breaks?',
        'Does the home feel calm?',
      ] },
      { h: 'Talk about the stay', ul: [
        'Walk through the routine from your care sheet.',
        'Agree how often the host will send photos or messages.',
        'Ask about the emergency plan and the vet.',
        'Confirm dates, drop-off and pick-up times, and the 4-digit code.',
      ] },
      { p: ['If anything feels wrong, you can walk away. You have not booked yet.'] },
    ],
    related: ['how-to-choose-a-pet-host', 'first-boarding-stay-checklist'],
  },
  {
    slug: 'walking-your-dog-in-gurgaon-heat',
    title: 'Walking your dog in Gurgaon\'s heat: safer times and signs to watch',
    description: 'Simple habits for safer walks in the Gurgaon summer, and signs that your dog is struggling.',
    sections: [
      { p: ['Summers in Gurgaon are long and hot. Dogs cool down by panting and through their paws, so heat affects them faster than it affects us. This guide is general information, not veterinary advice. Ask your vet about your own dog.'] },
      { h: 'Choose the time', ul: [
        'Early morning and after sunset are usually the safest times.',
        'Avoid late morning to late afternoon on hot days.',
        'Short, calm walks are better than long ones when it is hot.',
      ] },
      { h: 'Check the ground', p: ['Place the back of your hand on the pavement or road for five seconds. If it is too hot for you to hold it there, it is too hot for paws.'] },
      { h: 'Carry water and keep to shade', p: ['Offer small amounts of water often. Walk on grass or in shaded streets where you can.'] },
      { h: 'Signs of trouble', ul: [
        'Very heavy panting that does not ease when you rest.',
        'Drooling a lot, a dark red tongue or gums, or a wobbly walk.',
        'Vomiting, or collapsing.',
      ] },
      { p: ['If you see these signs, move to shade, offer water, cool your dog gently with water and call your vet straight away. Dogs with short noses, thick coats, older dogs and puppies need extra care.'] },
    ],
    related: ['how-to-choose-a-pet-host'],
  },
  {
    slug: 'vaccination-records-before-boarding',
    title: 'Vaccination records: what hosts usually ask for',
    description: 'Why hosts ask for vaccination records before a stay, and how to keep them ready.',
    sections: [
      { p: ['Many hosts ask to see a vaccination record before a stay, to protect your pet and the other animals in the home. This guide is general information. Ask your vet which vaccines your pet needs and when they are due.'] },
      { h: 'What hosts commonly ask about', ul: [
        'Rabies.',
        'The core vaccines for your pet\'s species, which your vet will name.',
        'Tick and flea prevention, and deworming dates.',
      ] },
      { h: 'Keeping records ready', ul: [
        'Keep the booklet or the vet\'s digital record where you can find it.',
        'Take a clear photo and keep it on your phone.',
        'Note the date each vaccine is next due. Book a visit early if it falls close to your stay.',
      ] },
      { h: 'If your pet is not up to date', p: ['Tell the host honestly. They may ask you to update the vaccine first, or decide not to host your pet. This is to keep every animal safe, not to turn you away.'] },
    ],
    related: ['what-to-pack-for-pet-boarding', 'first-boarding-stay-checklist'],
  },
  {
    slug: 'guest-pets-in-gurgaon-societies',
    title: 'Pets in Gurgaon housing societies: rules for hosts and guests',
    description: 'What hosts and pet parents should check about society rules before a guest pet stays in an apartment.',
    sections: [
      { p: ['Many people in Gurgaon live in apartment societies with their own rules about pets. This guide is general information and is not legal advice. Read your own society\'s rules.'] },
      { h: 'For hosts', ul: [
        'Read the bye-laws or ask the RWA or society office whether a guest pet is allowed and for how long.',
        'Think about the lift, the lobby and common areas, and how you will keep guest pets leashed and clean.',
        'Plan for noise. Barking at night upsets neighbours quickly.',
        'Tell your security staff who is visiting when pets are dropped off and picked up.',
      ] },
      { h: 'For pet parents', ul: [
        'Ask the host if the society allows guest pets.',
        'Follow the society\'s rules at drop-off and pick-up.',
        'Be on time, so pets are not waiting in common areas.',
      ] },
      { p: ['Good communication with neighbours helps everyone, and it protects the host\'s ability to keep hosting.'] },
    ],
    related: ['host-your-first-pet-guest'],
  },
  {
    slug: 'separation-anxiety-and-boarding',
    title: 'Easing separation worry before and after boarding',
    description: 'Gentle ways to help a worried pet get comfortable with time away from you.',
    sections: [
      { p: ['Some pets are relaxed when you leave. Others get worried: they pace, whine, refuse food or chew things. This guide is general information. If your pet is very distressed, talk to your vet.'] },
      { h: 'Practise short separations', ul: [
        'Leave for a few minutes, then come back calmly. Build up slowly.',
        'Do not make leaving or arriving a big event.',
        'Give a favourite chew or toy only when you leave.',
      ] },
      { h: 'Before a stay', ul: [
        'Use the meet and greet and a short daycare day to build comfort.',
        'Tell the host what your pet does when worried, and what helps.',
        'Send a worn t-shirt or blanket that smells like you.',
      ] },
      { h: 'After a stay', ul: [
        'Expect some tiredness for a day or two.',
        'Go back to your normal routine quickly.',
        'If your pet seems unwell, contact your vet and let the host know.',
      ] },
    ],
    related: ['first-boarding-stay-checklist', 'meet-and-greet-checklist'],
  },
  {
    slug: 'booking-pet-care-for-festivals-and-holidays',
    title: 'Booking pet care for Diwali, New Year and holidays',
    description: 'Why to book early for festivals and long weekends, and how to keep pets calm around fireworks.',
    sections: [
      { p: ['Diwali, New Year and long weekends are the busiest times for pet care. Good hosts fill up early, and travel plans often change late.'] },
      { h: 'Plan ahead', ul: [
        'Look for hosts and message them two to three weeks before.',
        'Book a meet and greet well ahead of the dates.',
        'Keep vaccination records and a care sheet ready.',
      ] },
      { h: 'Fireworks and loud noise', ul: [
        'Keep pets indoors with windows closed, and provide a quiet, familiar corner.',
        'Play calm background sound, and stay relaxed yourself.',
        'Make sure the collar tag has your number, because frightened pets can bolt.',
        'If your pet is very afraid of noise, speak to your vet well before the festival.',
      ] },
      { h: 'If your plans change', p: ['The cancellation policy is shown before you confirm a booking. Message your host as soon as plans change, so they can offer the dates to someone else.'] },
    ],
    related: ['how-to-choose-a-pet-host', 'what-to-pack-for-pet-boarding'],
  },
  {
    slug: 'host-your-first-pet-guest',
    title: 'Your first pet guest: a host\'s checklist',
    description: 'How to get your home and yourself ready for the first pet you look after.',
    sections: [
      { p: ['Your first guest is the one you will remember. A little preparation makes it relaxed for you and for the pet.'] },
      { h: 'Get the home ready', ul: [
        'Make balconies, windows and doors safe. Remove things the pet could chew or swallow.',
        'Set a quiet corner with a bed, water and a place for meals.',
        'Keep other pets apart at first, and introduce them slowly.',
      ] },
      { h: 'At the meet and greet', ul: [
        'Ask for the care sheet: food, routine, medicines, fears and the vet\'s name.',
        'Agree how often you will send updates.',
        'Check the vaccination record.',
        'Agree drop-off and pick-up times and the 4-digit code.',
      ] },
      { h: 'During the stay', ul: [
        'Send a photo and a short note each day. Parents relax when they hear from you.',
        'Keep to the routine on the care sheet.',
        'Tell the parent straight away if something worries you.',
      ] },
      { h: 'After the stay', p: ['Hand the pet back with the code, share how the stay went, and ask for a review. Reviews are how new hosts build trust.'] },
    ],
    related: ['guest-pets-in-gurgaon-societies', 'meet-and-greet-checklist'],
  },
];

module.exports = { SERVICES, HOST_PAGE, GUIDES };
