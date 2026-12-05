"""The fixed list of interests/topics used to tag the bank and (later) the learner's interests in the account.
No sensitive categories (health, religion, politics, sexuality) as interests, see the publication plan (GDPR).
id: stable key stored in the database; en/zh: labels; hint: what the generator should write about."""
TOPICS = [
    ("daily", "Daily life", "日常生活", "routines, home, chores, plans for the day"),
    ("food", "Food & cooking", "美食", "eating out, ordering, cooking, tastes, markets"),
    ("travel", "Travel", "旅行", "trips, hotels, tickets, sightseeing, asking the way"),
    ("transport", "Getting around", "交通", "metro, bus, taxi, train, traffic, directions in a city"),
    ("work", "Work & office", "工作", "colleagues, meetings, tasks, deadlines, job hunting"),
    ("business", "Business", "商务", "customers, sales, negotiations, companies, contracts"),
    ("tech", "Tech & IT", "科技", "phones, apps, computers, programming, the internet"),
    ("study", "School & studying", "学习", "classes, exams, homework, learning Chinese"),
    ("sports", "Sports & fitness", "运动", "running, gym, swimming, ball games, matches"),
    ("football", "Football", "足球", "matches, teams, training, watching games"),
    ("music", "Music", "音乐", "songs, concerts, instruments, singing"),
    ("film", "Film & TV", "影视", "movies, series, actors, cinema"),
    ("books", "Books & reading", "阅读", "novels, libraries, reading habits, writing"),
    ("shopping", "Shopping", "购物", "shops, prices, online shopping, returns, sizes"),
    ("money", "Money", "理财", "paying, saving, banks, budgets, prices"),
    ("family", "Family & friends", "家人朋友", "relatives, friends, celebrations, visiting"),
    ("social", "Social life", "社交", "invitations, chatting, dating, making friends, feelings"),
    ("nature", "Nature & weather", "自然天气", "weather, seasons, hiking, animals, the countryside"),
    ("pets", "Pets & animals", "宠物", "cats, dogs, caring for animals"),
    ("culture", "Chinese culture", "中国文化", "festivals, customs, tea, history, etiquette"),
    ("games", "Games & hobbies", "游戏爱好", "video games, board games, photography, crafts"),
    ("city", "Living in China", "在中国生活", "renting, neighbours, messaging apps, paying by phone, daily errands"),
    ("news", "News & society", "新闻社会", "neutral news-style sentences about cities, the economy, technology, environment"),
    ("science", "Science & environment", "科学环境", "space, climate, inventions, the environment"),
]
IDS = [t[0] for t in TOPICS]
