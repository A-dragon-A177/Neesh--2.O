/**
 * Startup word map: links the words people type to the words founders use.
 * One line per topic: label | words that mean the topic | words that are close to it.
 * A "~" in front marks an extra ("using AI", "for mobile"): it helps the order, but does not make a match by itself.
 */
const TOPICS = `
customer management (CRM)|crm, customer relationship, customer management, client management, contact management, lead management, sales pipeline|leads, follow up, sales, sales team, sales call, prospects, customer data, customer record, customer details, client details, deals, client list
sales|sales, selling, sales rep, outbound, cold email, cold calling, prospecting|pipeline, leads, quota, closing deals, b2b buyers, revenue
marketing|marketing, advertising, ads, ad campaign, brand awareness, promotion, seo, growth marketing|audience, content, campaigns, reach, social media, newsletter
customer support|customer support, customer service, helpdesk, help desk, support ticket, call center, call centre|tickets, complaints, chatbot, live chat, queries
stock and inventory|inventory, stock management, stock tracking, manage stock, warehouse, stockout, sku|stock, reorder, supplier, barcode, shelf, godown, expiry
shops and retail|retail, shop, store, kirana, supermarket, shopkeeper, small shop, grocery store, merchant|pos, point of sale, counter, billing, customers
online selling|ecommerce, e commerce, online store, online shop, marketplace, d2c, shopify, dropshipping|cart, checkout, seller, orders, delivery, catalogue
payments|payments, payment, upi, checkout, payment gateway, wallet, card payment|transaction, settlement, merchant, refund
billing and invoices|invoice, invoicing, billing, gst, e invoice, receipts|accounting, tax, payment reminder, ledger, overdue
accounting|accounting, bookkeeping, accounts, ledger, tax filing, expense tracking, expenses|gst, invoice, cash flow, audit, finance
loans and credit|loan, lending, credit, borrow, credit score, bnpl, microfinance, working capital|repayment, emi, collateral, interest rate, underwriting
personal money|personal finance, savings, saving money, budgeting, budget, money management|expenses, spending, goals, bank account
investing|investing, investment, stocks trading, mutual fund, trading, wealth management, portfolio|returns, market data, shares, crypto
raising money for a startup|fundraising, raise funding, venture capital, angel investor, seed round, pitch deck, investors|funding, vc, valuation, investor
insurance|insurance, insurer, claims, premium policy|policy, cover, risk
health care|healthcare, health care, hospital, clinic, doctor, patient, telemedicine, medical, healthtech, health|appointments, diagnosis, medicine, nurse, records, treatment
mental health|mental health, therapy, therapist, anxiety, depression, stress, burnout, counselling, counseling|wellbeing, mood, meditation, support group
fitness|fitness, gym, workout, exercise, personal trainer, yoga|health, training plan, steps, coach
food and diet|nutrition, diet, meal plan, calorie, healthy eating|food, recipes, weight, meals
restaurants|restaurant, cafe, kitchen, cloud kitchen, food delivery, menu, dining|orders, food, chef, table booking, waiters
farming|farming, farm, farmer, agriculture, agritech, crop, irrigation, soil|harvest, tractor, seeds, mandi, livestock, pump
learning|education, learning, edtech, student, teacher, school, tutor, tutoring, course, classroom, coaching class|exam, lessons, homework, college, skills, study
exam practice|exam preparation, test prep, mock test, competitive exam, upsc, jee, neet|exam, practice questions, study, students
hiring|hiring, recruitment, recruiting, recruiter, candidate, job board, talent acquisition, applicant tracking, ats|resume, interview, jobs, talent, employers
finding work|job search, find a job, job seeker, resume, cv, interview prep, careers|jobs, applications, employers, hiring
staff and HR|hr, human resources, payroll, attendance, employee management, leave management, staff management, onboarding employees|employees, staff, shift, salary, team
freelancers|freelance, freelancer, gig worker, gig economy, contractor|clients, projects, invoice, portfolio
remote teams|remote work, remote team, hybrid work, work from home, distributed team|collaboration, meetings, async, time zones
projects and tasks|project management, task management, to do list, todo, productivity, task tracking, workflow|deadline, team, planning, tasks, collaboration
notes and documents|note taking, notes app, document management, knowledge base, wiki, second brain|documents, files, search, writing
meetings and calendars|scheduling, calendar, appointment booking, booking system, meeting notes, meeting scheduler|appointments, reminders, meetings, slots
legal work|legal, lawyer, contracts, contract review, compliance, legaltech|agreement, regulation, audit, court, policy
security|cybersecurity, cyber security, data security, fraud, fraud detection, phishing, hacking, identity verification, kyc|breach, scam, password, risk, privacy
privacy|privacy, data privacy, gdpr, private data, consent management|personal data, encryption, security
delivery and logistics|logistics, delivery, shipping, courier, fleet, last mile, freight, supply chain, trucking|routes, drivers, warehouse, tracking, orders, container
getting around|mobility, ride sharing, carpool, commuting, public transport, taxi, bus, metro|traffic, drivers, riders, routes, travel
electric vehicles|electric vehicle, ev, ev charging, charging station, e rickshaw, battery swap, electric scooter|battery, charger, fleet, range
batteries|battery, battery health, battery swap, battery pack|charging, ev, energy storage
solar and clean energy|solar, renewable energy, clean energy, wind energy, solar panel, rooftop solar|electricity, power bill, panels, energy, grid
climate and waste|climate, carbon, sustainability, recycling, waste management, plastic waste, emissions, cleantech|environment, green, compost, waste, energy
water|water supply, drinking water, water quality, water purification, leakage|water, tanker, pipes, irrigation
travel|travel, tourism, trip planning, hotel, itinerary, backpacking, homestay, flight booking|trips, booking, guides, stay
homes and property|real estate, property, housing, rent, rental, tenant, landlord, apartment, pg accommodation, proptech|broker, lease, flat, society, home
home services|home services, plumber, electrician, house cleaning, maid, home repair|repairs, booking, maintenance, technician
building work|construction, building site, contractor site, architecture, interior design|materials, labour, site, blueprint
factories|manufacturing, factory, production line, industrial, machine maintenance, predictive maintenance|machines, downtime, quality check, supply
fashion|fashion, clothing, apparel, garment, wardrobe, jewellery, tailoring|style, size, designers, outfit
beauty|beauty, skincare, salon, makeup, haircare, cosmetics|appointments, stylist, products
children and parents|parenting, childcare, kids, children, daycare, baby, toddler|parents, school, safety, activities
older people|elderly, senior care, elder care, seniors, aging parents, caregiver|health, loneliness, medicine, family
pets|pets, pet care, dog, cat, veterinary, vet, dogs|animals, grooming, pet food
events|events, event planning, ticketing, wedding, conference, event management|venues, guests, tickets, vendors
meeting people|dating, matchmaking, friendship, meet people, social network, community building, community|friends, groups, networking, members, social
founders and co-founders|cofounder, co founder, find a co founder, startup community, founder network, early customers, startup validation, validate my idea, idea validation|founders, feedback, networking, first users
creators|creator, content creator, influencer, youtuber, creator economy, podcast, podcasting|audience, video, sponsorship, followers
video|video editing, video creation, short video, reels, video marketing, video hosting|video, clips, editing, content
writing|copywriting, content writing, blog writing, writing assistant, ghostwriting|content, blog, text, editing
design|graphic design, ui design, logo design, web design, design tool|templates, brand, creative
music|music, musician, songs, audio production, concerts|artists, audio, playlist
games|gaming, games, esports, mobile game, game development|players, streaming, tournaments
sports|sports, cricket, football, athletes, sports training|teams, players, coach, matches
news|news, journalism, media, newsletter, fact checking|articles, readers, misinformation
language|translation, language learning, multilingual, regional language, voice typing|speech, hindi, tamil, english, accent
building software|developer tools, devtools, api, coding, code review, software testing, debugging, devops, programmer, deployment|developers, code, bugs, servers, engineers
websites and apps without code|no code, low code, website builder, app builder|templates, drag and drop, websites
data and reports|analytics, data analysis, dashboard, business intelligence, reporting, data pipeline|reports, metrics, insights, data, charts
surveys and feedback|survey, user research, customer feedback, feedback collection, user testing|feedback, responses, insights, interviews
robots and hardware|robotics, robot, drone, iot, sensors, hardware, wearable, smart device, quantum|devices, automation, machines, monitoring
virtual reality|virtual reality, augmented reality, vr, ar, metaverse, 3d|headset, immersive, simulation
blockchain|blockchain, crypto, web3, nft, defi, smart contract|tokens, wallet, decentralized
charity and government|ngo, nonprofit, charity, donation, government scheme, civic, public service|volunteers, citizens, welfare, village
women's safety and health|women safety, womens safety, women health, menstrual, pregnancy, maternity, femtech|women, safety, period
disability|accessibility, disability, blind, deaf, wheelchair, visually impaired|assistive, inclusive, screen reader
emergency help|emergency, ambulance, disaster, first aid, blood donation|rescue, alerts, safety
~AI|ai, artificial intelligence, machine learning, ml, llm, gpt, generative ai, ai agent, ai agents, agentic, deep learning|chatbot, copilot, prediction, automated, voice assistant, smart
~automation|automation, automate, automated, automatic, autopilot|workflow, bot, agent, reminders
~chatbots|chatbot, chat bot, virtual assistant, voice bot, conversational|chat, assistant, whatsapp bot
~WhatsApp|whatsapp|chat, messages
~phones|mobile app, android, ios, phone app|mobile, smartphone, phone
~small businesses|small business, sme, smb, msme, small shops, small companies, local business|shops, owners, startups
~big companies|enterprise, large companies, corporate|teams, compliance
~India|india, indian, bharat, tier 2, tier 3, rural|village, hindi, upi, rupee
~online software|saas, subscription software, cloud software, b2b software|software, dashboard, subscription
~low cost|affordable, cheap, cheaper, low cost, pay less, save money, budget friendly, free|price, saves money
~offline use|offline, without internet, low bandwidth|sync, network
`;

export interface Topic {
  label: string;
  extra: boolean;
  strong: string[];
  near: string[];
}

export const topics: Topic[] = TOPICS.trim().split('\n').map((line) => {
  const [label, strong, near] = line.split('|');
  const list = (s: string) => s.split(',').map((x) => x.trim()).filter(Boolean);
  return { label: label.replace(/^~/, ''), extra: label.startsWith('~'), strong: list(strong), near: list(near) };
});
