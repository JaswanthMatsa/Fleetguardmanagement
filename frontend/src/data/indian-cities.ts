export interface IndianCity {
  id: string;
  name: string;
  state: string;
  hubName: string;
  lat: number;
  lng: number;
  category: 'Metropolitan Hub' | 'Industrial Hub' | 'Port Terminal' | 'Tier-1 City' | 'Regional Logistics Park';
}

export const INDIAN_CITIES: IndianCity[] = [
  // --- TELANGANA ---
  {
    id: 'hyderabad-ts',
    name: 'Hyderabad',
    state: 'Telangana',
    hubName: 'Hyderabad Cyberabad Multi-Cargo Park (TS)',
    lat: 17.3850,
    lng: 78.4867,
    category: 'Metropolitan Hub'
  },
  {
    id: 'warangal-ts',
    name: 'Warangal',
    state: 'Telangana',
    hubName: 'Warangal Mega Textile & Logistics Hub (TS)',
    lat: 17.9689,
    lng: 79.5941,
    category: 'Industrial Hub'
  },
  {
    id: 'nizamabad-ts',
    name: 'Nizamabad',
    state: 'Telangana',
    hubName: 'Nizamabad North Agro-Cargo Terminal (TS)',
    lat: 18.6725,
    lng: 78.0941,
    category: 'Regional Logistics Park'
  },
  {
    id: 'karimnagar-ts',
    name: 'Karimnagar',
    state: 'Telangana',
    hubName: 'Karimnagar Granite & Mineral Cargo Hub (TS)',
    lat: 18.4386,
    lng: 79.1288,
    category: 'Industrial Hub'
  },

  // --- PUNJAB ---
  {
    id: 'amritsar-pb',
    name: 'Amritsar',
    state: 'Punjab',
    hubName: 'Amritsar Multimodal Freight Complex (PB)',
    lat: 31.6340,
    lng: 74.8723,
    category: 'Tier-1 City'
  },
  {
    id: 'ludhiana-pb',
    name: 'Ludhiana',
    state: 'Punjab',
    hubName: 'Ludhiana Dry Port & Industrial Cargo Hub (PB)',
    lat: 30.9010,
    lng: 75.8573,
    category: 'Industrial Hub'
  },
  {
    id: 'jalandhar-pb',
    name: 'Jalandhar',
    state: 'Punjab',
    hubName: 'Jalandhar Sports Goods & Leather Logistics (PB)',
    lat: 31.3260,
    lng: 75.5762,
    category: 'Industrial Hub'
  },
  {
    id: 'patiala-pb',
    name: 'Patiala',
    state: 'Punjab',
    hubName: 'Patiala Central Agro & Heritage Freight Terminal (PB)',
    lat: 30.3398,
    lng: 76.3869,
    category: 'Regional Logistics Park'
  },
  {
    id: 'bathinda-pb',
    name: 'Bathinda',
    state: 'Punjab',
    hubName: 'Bathinda Petrochemical & Fertilizer Logistics Yard (PB)',
    lat: 30.2110,
    lng: 74.9455,
    category: 'Industrial Hub'
  },
  {
    id: 'mohali-pb',
    name: 'Mohali (SAS Nagar)',
    state: 'Punjab',
    hubName: 'Mohali IT & Precision Cargo Terminal (PB)',
    lat: 30.7046,
    lng: 76.7179,
    category: 'Tier-1 City'
  },
  {
    id: 'pathankot-pb',
    name: 'Pathankot',
    state: 'Punjab',
    hubName: 'Pathankot Northern Himalayan Transit Hub (PB)',
    lat: 32.2684,
    lng: 75.6499,
    category: 'Regional Logistics Park'
  },

  // --- KARNATAKA ---
  {
    id: 'bengaluru-ka',
    name: 'Bengaluru',
    state: 'Karnataka',
    hubName: 'Bengaluru Tech Logistics Hub (KA)',
    lat: 12.9716,
    lng: 77.5946,
    category: 'Metropolitan Hub'
  },
  {
    id: 'mysuru-ka',
    name: 'Mysuru',
    state: 'Karnataka',
    hubName: 'Mysuru Industrial Cargo Depot (KA)',
    lat: 12.2958,
    lng: 76.6394,
    category: 'Tier-1 City'
  },
  {
    id: 'hubballi-ka',
    name: 'Hubballi-Dharwad',
    state: 'Karnataka',
    hubName: 'Hubballi Golden Quadrilateral Freight Junction (KA)',
    lat: 15.3647,
    lng: 75.1240,
    category: 'Industrial Hub'
  },
  {
    id: 'mangaluru-ka',
    name: 'Mangaluru',
    state: 'Karnataka',
    hubName: 'New Mangalore Sea Port & Container Dock (KA)',
    lat: 12.9141,
    lng: 74.8560,
    category: 'Port Terminal'
  },
  {
    id: 'belagavi-ka',
    name: 'Belagavi',
    state: 'Karnataka',
    hubName: 'Belagavi Heavy Machining Logistics Hub (KA)',
    lat: 15.8497,
    lng: 74.4977,
    category: 'Industrial Hub'
  },

  // --- MAHARASHTRA ---
  {
    id: 'mumbai-mh',
    name: 'Mumbai',
    state: 'Maharashtra',
    hubName: 'Jawaharlal Nehru Port Trust (JNPT Mumbai, MH)',
    lat: 19.0760,
    lng: 72.8777,
    category: 'Metropolitan Hub'
  },
  {
    id: 'pune-mh',
    name: 'Pune',
    state: 'Maharashtra',
    hubName: 'Pune Hinjewadi Auto & Electronics Freight Hub (MH)',
    lat: 18.5204,
    lng: 73.8567,
    category: 'Metropolitan Hub'
  },
  {
    id: 'nagpur-mh',
    name: 'Nagpur',
    state: 'Maharashtra',
    hubName: 'Nagpur MIHAN Multi-Modal Cargo Center of India (MH)',
    lat: 21.1458,
    lng: 79.0882,
    category: 'Metropolitan Hub'
  },
  {
    id: 'nashik-mh',
    name: 'Nashik',
    state: 'Maharashtra',
    hubName: 'Nashik Agro-Industrial Terminal (MH)',
    lat: 19.9975,
    lng: 73.7898,
    category: 'Industrial Hub'
  },
  {
    id: 'aurangabad-mh',
    name: 'Chhatrapati Sambhajinagar (Aurangabad)',
    state: 'Maharashtra',
    hubName: 'Aurangabad DMIC Industrial Logistics Corridor (MH)',
    lat: 19.8762,
    lng: 75.3433,
    category: 'Industrial Hub'
  },
  {
    id: 'kolhapur-mh',
    name: 'Kolhapur',
    state: 'Maharashtra',
    hubName: 'Kolhapur Engineering Freight Cluster (MH)',
    lat: 16.7050,
    lng: 74.2433,
    category: 'Industrial Hub'
  },

  // --- DELHI NCR & HARYANA ---
  {
    id: 'delhi-dl',
    name: 'Delhi NCR',
    state: 'Delhi',
    hubName: 'Delhi NCR Multimodal Logistics Park (DL)',
    lat: 28.6139,
    lng: 77.2090,
    category: 'Metropolitan Hub'
  },
  {
    id: 'gurugram-hr',
    name: 'Gurugram',
    state: 'Haryana',
    hubName: 'Gurugram Manesar Express Cargo Terminal (HR)',
    lat: 28.4595,
    lng: 77.0266,
    category: 'Metropolitan Hub'
  },
  {
    id: 'faridabad-hr',
    name: 'Faridabad',
    state: 'Haryana',
    hubName: 'Faridabad Heavy Manufacturing Hub (HR)',
    lat: 28.4089,
    lng: 77.3178,
    category: 'Industrial Hub'
  },
  {
    id: 'chandigarh-ch',
    name: 'Chandigarh',
    state: 'Chandigarh',
    hubName: 'Chandigarh Tri-City Distribution Park (CH)',
    lat: 30.7333,
    lng: 76.7794,
    category: 'Tier-1 City'
  },
  {
    id: 'ambala-hr',
    name: 'Ambala',
    state: 'Haryana',
    hubName: 'Ambala Northern Railway Freight Junction (HR)',
    lat: 30.3782,
    lng: 76.7767,
    category: 'Regional Logistics Park'
  },

  // --- TAMIL NADU ---
  {
    id: 'chennai-tn',
    name: 'Chennai',
    state: 'Tamil Nadu',
    hubName: 'Chennai Port Container Terminal (TN)',
    lat: 13.0827,
    lng: 80.2707,
    category: 'Metropolitan Hub'
  },
  {
    id: 'coimbatore-tn',
    name: 'Coimbatore',
    state: 'Tamil Nadu',
    hubName: 'Coimbatore Textile & Pump Machinery Hub (TN)',
    lat: 11.0168,
    lng: 76.9558,
    category: 'Industrial Hub'
  },
  {
    id: 'madurai-tn',
    name: 'Madurai',
    state: 'Tamil Nadu',
    hubName: 'Madurai Southern Agro & Industrial Depot (TN)',
    lat: 9.9252,
    lng: 78.1198,
    category: 'Tier-1 City'
  },
  {
    id: 'tiruchirappalli-tn',
    name: 'Tiruchirappalli (Trichy)',
    state: 'Tamil Nadu',
    hubName: 'Trichy Central Heavy Engineering Hub (TN)',
    lat: 10.7905,
    lng: 78.7047,
    category: 'Industrial Hub'
  },
  {
    id: 'salem-tn',
    name: 'Salem',
    state: 'Tamil Nadu',
    hubName: 'Salem Steel & Mineral Logistics Yard (TN)',
    lat: 11.6643,
    lng: 78.1460,
    category: 'Industrial Hub'
  },

  // --- GUJARAT ---
  {
    id: 'ahmedabad-gj',
    name: 'Ahmedabad',
    state: 'Gujarat',
    hubName: 'Ahmedabad Sanand Mega Industrial Park (GJ)',
    lat: 23.0225,
    lng: 72.5714,
    category: 'Metropolitan Hub'
  },
  {
    id: 'surat-gj',
    name: 'Surat',
    state: 'Gujarat',
    hubName: 'Surat Hazira Port & Textile Freight Complex (GJ)',
    lat: 21.1702,
    lng: 72.8311,
    category: 'Metropolitan Hub'
  },
  {
    id: 'vadodara-gj',
    name: 'Vadodara',
    state: 'Gujarat',
    hubName: 'Vadodara Petrochemical Logistics Terminal (GJ)',
    lat: 22.3072,
    lng: 73.1812,
    category: 'Industrial Hub'
  },
  {
    id: 'rajkot-gj',
    name: 'Rajkot',
    state: 'Gujarat',
    hubName: 'Rajkot Saurashtra Industrial Freight Hub (GJ)',
    lat: 22.3039,
    lng: 70.8022,
    category: 'Industrial Hub'
  },
  {
    id: 'mundra-gj',
    name: 'Mundra',
    state: 'Gujarat',
    hubName: 'Mundra Mega Container Port Terminal (GJ)',
    lat: 22.8400,
    lng: 69.7000,
    category: 'Port Terminal'
  },

  // --- RAJASTHAN ---
  {
    id: 'jaipur-rj',
    name: 'Jaipur',
    state: 'Rajasthan',
    hubName: 'Jaipur RIICO Industrial Logistics Hub (RJ)',
    lat: 26.9124,
    lng: 75.7873,
    category: 'Tier-1 City'
  },
  {
    id: 'jodhpur-rj',
    name: 'Jodhpur',
    state: 'Rajasthan',
    hubName: 'Jodhpur Marwar Freight & Handicrafts Depot (RJ)',
    lat: 26.2389,
    lng: 73.0243,
    category: 'Tier-1 City'
  },
  {
    id: 'udaipur-rj',
    name: 'Udaipur',
    state: 'Rajasthan',
    hubName: 'Udaipur Mineral & Zinc Freight Complex (RJ)',
    lat: 24.5854,
    lng: 73.7125,
    category: 'Regional Logistics Park'
  },
  {
    id: 'kota-rj',
    name: 'Kota',
    state: 'Rajasthan',
    hubName: 'Kota Chemical & Energy Corridor Terminal (RJ)',
    lat: 25.2138,
    lng: 75.8648,
    category: 'Industrial Hub'
  },

  // --- WEST BENGAL & EAST ---
  {
    id: 'kolkata-wb',
    name: 'Kolkata',
    state: 'West Bengal',
    hubName: 'Kolkata Syama Prasad Port Terminal (WB)',
    lat: 22.5726,
    lng: 88.3639,
    category: 'Metropolitan Hub'
  },
  {
    id: 'siliguri-wb',
    name: 'Siliguri',
    state: 'West Bengal',
    hubName: 'Siliguri Northeast Gateway Logistics Park (WB)',
    lat: 26.7271,
    lng: 88.3953,
    category: 'Regional Logistics Park'
  },
  {
    id: 'bhubaneswar-od',
    name: 'Bhubaneswar',
    state: 'Odisha',
    hubName: 'Bhubaneswar Logistics & Cargo Hub (OD)',
    lat: 20.2961,
    lng: 85.8245,
    category: 'Tier-1 City'
  },
  {
    id: 'jamshedpur-jh',
    name: 'Jamshedpur',
    state: 'Jharkhand',
    hubName: 'Jamshedpur Tata Steel Freight Complex (JH)',
    lat: 22.8046,
    lng: 86.2029,
    category: 'Industrial Hub'
  },
  {
    id: 'ranchi-jh',
    name: 'Ranchi',
    state: 'Jharkhand',
    hubName: 'Ranchi Mineral Cargo Depot (JH)',
    lat: 23.3441,
    lng: 85.3096,
    category: 'Tier-1 City'
  },
  {
    id: 'patna-br',
    name: 'Patna',
    state: 'Bihar',
    hubName: 'Patna Gangetic Freight Logistics Terminal (BR)',
    lat: 25.5941,
    lng: 85.1376,
    category: 'Tier-1 City'
  },

  // --- UTTAR PRADESH ---
  {
    id: 'lucknow-up',
    name: 'Lucknow',
    state: 'Uttar Pradesh',
    hubName: 'Lucknow Transport Nagar Central Hub (UP)',
    lat: 26.8467,
    lng: 80.9462,
    category: 'Metropolitan Hub'
  },
  {
    id: 'kanpur-up',
    name: 'Kanpur',
    state: 'Uttar Pradesh',
    hubName: 'Kanpur Leather & Heavy Cargo Complex (UP)',
    lat: 26.4499,
    lng: 80.3319,
    category: 'Industrial Hub'
  },
  {
    id: 'noida-up',
    name: 'Noida',
    state: 'Uttar Pradesh',
    hubName: 'Noida Tech & Electronics Expressway Hub (UP)',
    lat: 28.5355,
    lng: 77.3910,
    category: 'Metropolitan Hub'
  },
  {
    id: 'varanasi-up',
    name: 'Varanasi',
    state: 'Uttar Pradesh',
    hubName: 'Varanasi Multimodal Freight Terminal (UP)',
    lat: 25.3176,
    lng: 82.9739,
    category: 'Tier-1 City'
  },
  {
    id: 'agra-up',
    name: 'Agra',
    state: 'Uttar Pradesh',
    hubName: 'Agra Yamuna Expressway Freight Yard (UP)',
    lat: 27.1767,
    lng: 78.0081,
    category: 'Tier-1 City'
  },

  // --- KERALA ---
  {
    id: 'kochi-kl',
    name: 'Kochi (Cochin)',
    state: 'Kerala',
    hubName: 'Cochin Vallarpadam International Transshipment Terminal (KL)',
    lat: 9.9312,
    lng: 76.2673,
    category: 'Port Terminal'
  },
  {
    id: 'thiruvananthapuram-kl',
    name: 'Thiruvananthapuram',
    state: 'Kerala',
    hubName: 'Vizhinjam Deepwater Port Cargo Terminal (KL)',
    lat: 8.5241,
    lng: 76.9366,
    category: 'Port Terminal'
  },
  {
    id: 'kozhikode-kl',
    name: 'Kozhikode (Calicut)',
    state: 'Kerala',
    hubName: 'Calicut Malabar Cargo Terminal (KL)',
    lat: 11.2588,
    lng: 75.7804,
    category: 'Tier-1 City'
  },

  // --- MADHYA PRADESH ---
  {
    id: 'indore-mp',
    name: 'Indore',
    state: 'Madhya Pradesh',
    hubName: 'Indore Pithampur Auto & Pharma Cluster (MP)',
    lat: 22.7196,
    lng: 75.8577,
    category: 'Metropolitan Hub'
  },
  {
    id: 'bhopal-mp',
    name: 'Bhopal',
    state: 'Madhya Pradesh',
    hubName: 'Bhopal Mandideep Industrial Terminal (MP)',
    lat: 23.2599,
    lng: 77.4126,
    category: 'Tier-1 City'
  },
  {
    id: 'gwalior-mp',
    name: 'Gwalior',
    state: 'Madhya Pradesh',
    hubName: 'Gwalior Northern MP Freight Yard (MP)',
    lat: 26.2183,
    lng: 78.1828,
    category: 'Regional Logistics Park'
  },

  // --- ANDHRA PRADESH ---
  {
    id: 'visakhapatnam-ap',
    name: 'Visakhapatnam (Vizag)',
    state: 'Andhra Pradesh',
    hubName: 'Visakhapatnam Deep Sea Port & Steel Cargo Terminal (AP)',
    lat: 17.6868,
    lng: 83.2185,
    category: 'Port Terminal'
  },
  {
    id: 'vijayawada-ap',
    name: 'Vijayawada',
    state: 'Andhra Pradesh',
    hubName: 'Vijayawada Krishna Agro-Logistics Center (AP)',
    lat: 16.5062,
    lng: 80.6480,
    category: 'Tier-1 City'
  },
  {
    id: 'tirupati-ap',
    name: 'Tirupati (Sri City)',
    state: 'Andhra Pradesh',
    hubName: 'Sri City SEZ Electronics Freight Complex (AP)',
    lat: 13.6288,
    lng: 79.4192,
    category: 'Industrial Hub'
  }
];
