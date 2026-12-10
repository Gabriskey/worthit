window.WorthItSpendItCategories = [
  { name:'Food & Drinks', iconKey:'utensils', color:'#AF5031', subs:['Bar, cafe','Groceries','Restaurant, fast-food'] },

  { name:'Shopping', iconKey:'shopping-bag', color:'#77C7CC', subs:[
    'Clothes & shoes',
    'Drug-store, chemist',
    'Electronics, accessories',
    'Free time',
    'Gifts, joy',
    'Health and beauty',
    'Home, garden',
    'Jewels, accessories',
    'Kids',
    'Pets, animals',
    'Stationery, tools'
  ] },

  { name:'Housing', iconKey:'house', color:'#F28A13', subs:[
    'Energy, utilities',
    'Maintenance, repairs',
    'Family',
    'Property insurance',
    'Rent',
    'Services'
  ] },

  { name:'Transportation', iconKey:'bus', color:'#092F33', subs:[
    'Business trips',
    'Long distance',
    'Public transport',
    'Taxi'
  ] },

  { name:'Vehicle', iconKey:'car-front', color:'#092F33', subs:[
    'Fuel',
    'Leasing',
    'Parking',
    'Rentals',
    'Vehicle insurance',
    'Vehicle maintenance'
  ] },

  { name:'Life & Entertainment', iconKey:'ticket', color:'#4B5B34', subs:[
    'Active sport, fitness',
    'Alcohol, tobacco',
    'Books, audio, subscriptions',
    'Charity, gifts',
    'Culture, sport events',
    'Education, development',
    'Health care, doctor',
    'Maggie',
    'Holiday, trips, hotels',
    'Life events',
    'Cigarettes',
    'TV, Streaming',
    'Wellness, beauty'
  ] },

  { name:'Communication, PC', iconKey:'laptop', color:'#890204', subs:[
    'Internet',
    'Phone, cell phone',
    'Postal services',
    'Software, apps, games'
  ] },

  { name:'Financial expenses', iconKey:'receipt-text', color:'#7D6A91', subs:[
    'Advisory',
    'Charges, Fees',
    'Child Support',
    'Fines',
    'Insurances',
    'Loan, interests',
    'Taxes'
  ] },

  { name:'Investments', iconKey:'trending-up', color:'#B8845F', subs:[
    'Collections',
    'Financial investments',
    'Realty',
    'Savings',
    'Vehicles, chattels'
  ] },

  { name:'Income', iconKey:'banknote', color:'#D7A958', subs:[
    'Checks, coupons',
    'Child Support',
    'Dues & grants',
    'Gifts',
    'Interests, dividends',
    'Lending, renting',
    'Lottery, gambling',
    'Refunds (tax, purchase)',
    'Rental income',
    'Sale',
    'Wage, invoices'
  ] },

  { name:'Others', iconKey:'ellipsis', color:'#74766F', subs:['Missing'] }
];

// Display metadata only. No icon keys are persisted in financial records.
window.renderWorthItCategoryIcon = function(name, colored = true) {
  const category = window.WorthItSpendItCategories.find(item => item.name === name) || window.WorthItSpendItCategories[10]
  const rgb = category.color.slice(1).match(/../g).map(value => parseInt(value,16) / 255).map(value => value <= .04045 ? value/12.92 : ((value+.055)/1.055)**2.4)
  const luminance = .2126*rgb[0]+.7152*rgb[1]+.0722*rgb[2]
  const foreground = (luminance+.05)/.059 > 1.05/(luminance+.05) ? '#18181b' : '#ffffff'
  const svg = window.WorthItIcons.render(category.iconKey)
  return colored ? svg.replace('<svg ', '<svg style="color:'+foreground+';" ') : svg
}
