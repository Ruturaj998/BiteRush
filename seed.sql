INSERT INTO shops(id,name,area,category,photo,eta,approved) VALUES
(1,'Dum & Spice','Patia','Biryani',0,25,1),(2,'Stack House','Saheed Nagar','Burgers',1,30,1),(3,'Crust Club','Patia','Pizza',2,22,1),(4,'The Dosa Co.','Chandrasekharpur','South Indian',3,18,1),(5,'Copper Kadai','Patia','North Indian',4,28,1),(6,'Momo Lane','Saheed Nagar','Momos',5,24,1),(7,'Scoop Theory','Patia','Desserts',6,15,1),(8,'Green Room','Chandrasekharpur','Healthy',7,20,1),(9,'Wok Street','Saheed Nagar','Chinese',8,32,1),(10,'Bowl Stories','Patia','Healthy',7,28,0);
INSERT INTO menu(shop,name,price,veg,photo) VALUES
(1,'Chicken dum biryani',249,0,0),(1,'Paneer butter masala',209,1,4),(1,'Vegetable biryani',189,1,0),
(2,'Classic chicken burger',179,0,1),(2,'Paneer crunch burger',169,1,1),(2,'Chocolate sundae',139,1,6),
(3,'Margherita pizza',249,1,2),(3,'Double cheese pizza',299,1,2),(3,'Garden salad',159,1,7),
(4,'Masala dosa',99,1,3),(4,'Ghee roast dosa',129,1,3),(4,'Mysore masala dosa',149,1,3),
(5,'Paneer butter masala',229,1,4),(5,'Chicken biryani',289,0,0),(5,'Kadai paneer',199,1,4),
(6,'Steamed veg momos',119,1,5),(6,'Chicken momos',149,0,5),(6,'Chilli garlic noodles',169,1,8),
(7,'Brownie sundae',169,1,6),(7,'Double chocolate sundae',189,1,6),
(8,'Avocado quinoa bowl',249,1,7),(8,'Garden salad',159,1,7),
(9,'Vegetable hakka noodles',159,1,8),(9,'Chicken noodles',189,0,8),(9,'Steamed momos',129,1,5),
(10,'Avocado salad',219,1,7);
