// ============================================================
//  ТОВАРЫ И КОНТАКТЫ
//  Когда подключена база (config.js), товары меняют в кабинете admin.html,
//  а этот файл остаётся запасным на случай, если база недоступна.
//
//  image  исходное фото
//  photo  облегчённая копия (images/web/…-480.webp и …-960.webp).
//         Меняете фото? Замените файл image и удалите строку photo.
//  focus  какая часть фото видна в узком кадре
//  size   "clothes" (S–XXL), "shoes" (36–45) или "none" (без размера)
//  У отдельной вещи можно добавить своё фото: image: "images/имя.jpg"
// ============================================================

window.SHOP = {
    telegram: "gavhar_rahmatullayeva",          // сюда приходят заказы
    whatsapp: "998941959824",                   // и сюда, если клиент выбрал WhatsApp
    phone: "+998 94 195 98 24",
    channel: "https://t.me/+1rpc2rO3Y7BhNzBi",
    sizes: {
        clothes: ["S", "M", "L", "XL", "XXL"],
        shoes: ["36", "37", "38", "39", "40", "41", "42", "43", "44", "45"]
    }
};

window.PRODUCTS = [
    {
        id: 1,
        title: { ru: "Классический", uz: "Klassik", en: "Classic" },
        price: "$9",
        description: { ru: "Жакет, прямые брюки", uz: "Jaket, shim", en: "Jacket, straight pants" },
        image: "images/classic.jpg",
        photo: "images/web/classic",
        focus: "52% 20%",
        items: [
            { name: { ru: "Жакет классический", uz: "Klassik jaket", en: "Classic jacket" }, price: "$14-$44", size: "clothes" },
            { name: { ru: "Брюки прямые", uz: "To'g'ri shim", en: "Straight pants" }, price: "$19-$59", size: "clothes" },
            { name: { ru: "Рубашка белая", uz: "Oq ko'ylak", en: "White shirt" }, price: "$9-$29", size: "clothes" },
            { name: { ru: "Галстук", uz: "Galstuk", en: "Tie" }, price: "$9-$30", size: "none" }
        ]
    },
    {
        id: 2,
        title: { ru: "Уличный", uz: "Ko'cha", en: "Street" },
        price: "$9",
        description: { ru: "Худи, кепка", uz: "Hudi, kepka", en: "Hoodie, cap" },
        image: "images/street.jpg",
        photo: "images/web/street",
        focus: "70% 40%",
        items: [
            { name: { ru: "Оверсайз", uz: "Oversayz", en: "Oversize" }, price: "$15-$45", size: "clothes" },
            { name: { ru: "Штаны", uz: "Shim", en: "Pants" }, price: "$12-$75", size: "clothes" },
            { name: { ru: "Кепка бейсболка", uz: "Beyzbol kepka", en: "Baseball cap" }, price: "$5-$25", size: "none" },
            { name: { ru: "Футболка", uz: "Futbolka", en: "T-shirt" }, price: "$10-$40", size: "clothes" }
        ]
    },
    {
        id: 3,
        title: { ru: "Премиум", uz: "Premium", en: "Premium" },
        price: "$59",
        description: { ru: "Пальто, аксессуары", uz: "Palto, aksessuarlar", en: "Coat, accessories" },
        image: "images/premium.jpg",
        photo: "images/web/premium",
        focus: "28% 30%",
        items: [
            { name: { ru: "Пальто", uz: "Palto", en: "Coat" }, price: "$49-$159", size: "clothes" },
            { name: { ru: "Шелковый платок", uz: "Shoyu ro'mol", en: "Silk scarf" }, price: "$9-$49", size: "none" },
            { name: { ru: "Ремень", uz: "Kamar", en: "Belt" }, price: "$5-$35", size: "none" },
            { name: { ru: "Запонки", uz: "Zaponka", en: "Cufflinks" }, price: "$10-$30", size: "none" }
        ]
    },
    {
        id: 4,
        title: { ru: "Спорт", uz: "Sport", en: "Sport" },
        price: "$29",
        description: { ru: "Кроссовки, ветровка", uz: "Krossovkalar, vetrovka", en: "Sneakers, windbreaker" },
        image: "images/sport.jpg",
        photo: "images/web/sport",
        focus: "48% 60%",
        items: [
            { name: { ru: "Кроссовки", uz: "Krossovkalar", en: "Sneakers" }, price: "$19-$99", size: "shoes" },
            { name: { ru: "Ветровка дождевик", uz: "Yomg'irli vetrovka", en: "Raincoat windbreaker" }, price: "$10-$40", size: "clothes" },
            { name: { ru: "Спортивные штаны", uz: "Sport shim", en: "Sports pants" }, price: "$9-$49", size: "clothes" },
            { name: { ru: "Футболка спорт", uz: "Sport futbolka", en: "Sport t-shirt" }, price: "$10-$50", size: "clothes" }
        ]
    },
    {
        id: 5,
        title: { ru: "Деловой", uz: "Ishbilarmon", en: "Business" },
        price: "$39",
        description: { ru: "Костюм, галстук", uz: "Kostyum, galstuk", en: "Suit, tie" },
        image: "images/business.jpg",
        photo: "images/web/business",
        focus: "52% 30%",
        items: [
            { name: { ru: "Костюм", uz: "Kostyum", en: "Two-piece suit" }, price: "$49-$149", size: "clothes" },
            { name: { ru: "Сорочка классик", uz: "Klassik ko'ylak", en: "Classic shirt" }, price: "$19-$49", size: "clothes" },
            { name: { ru: "Галстук деловой", uz: "Ishbilarmon galstuk", en: "Business tie" }, price: "$5-$25", size: "none" },
            { name: { ru: "Туфли кожа", uz: "Tufli", en: "Leather shoes" }, price: "$25-$75", size: "shoes" }
        ]
    },
    {
        id: 6,
        title: { ru: "Эко-стиль", uz: "Eko-stil", en: "Eco-style" },
        price: "$15",
        description: { ru: "Хлопок, оверсайз", uz: "Paxta, oversayz", en: "Cotton, oversize" },
        image: "images/eco.jpg",
        photo: "images/web/eco",
        focus: "22% 90%",
        items: [
            { name: { ru: "Льняной костюм", uz: "Eco-kostyum", en: "Linen suit" }, price: "$29-$89", size: "clothes" },
            { name: { ru: "Хлопковая рубаха", uz: "Paxta ko'ylak", en: "Cotton shirt" }, price: "$19-$49", size: "clothes" },
            { name: { ru: "Брюки оверсайз", uz: "Oversayz shim", en: "Oversize pants" }, price: "$9-$59", size: "clothes" },
            { name: { ru: "Сумка холщовая", uz: "Xolsha sumka", en: "Canvas bag" }, price: "$19-$79", size: "none" }
        ]
    }
];
