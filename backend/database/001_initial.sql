-- MySQL dump 10.13  Distrib 8.4.13, for Win64 (x86_64)
--
-- Host: 127.0.0.1    Database: resky
-- ------------------------------------------------------
-- Server version	8.4.13

/*!40101 SET @OLD_CHARACTER_SET_CLIENT=@@CHARACTER_SET_CLIENT */;
/*!40101 SET @OLD_CHARACTER_SET_RESULTS=@@CHARACTER_SET_RESULTS */;
/*!40101 SET @OLD_COLLATION_CONNECTION=@@COLLATION_CONNECTION */;
/*!50503 SET NAMES utf8mb4 */;
/*!40103 SET @OLD_TIME_ZONE=@@TIME_ZONE */;
/*!40103 SET TIME_ZONE='+00:00' */;
/*!40014 SET @OLD_UNIQUE_CHECKS=@@UNIQUE_CHECKS, UNIQUE_CHECKS=0 */;
/*!40014 SET @OLD_FOREIGN_KEY_CHECKS=@@FOREIGN_KEY_CHECKS, FOREIGN_KEY_CHECKS=0 */;
/*!40101 SET @OLD_SQL_MODE=@@SQL_MODE, SQL_MODE='NO_AUTO_VALUE_ON_ZERO' */;
/*!40111 SET @OLD_SQL_NOTES=@@SQL_NOTES, SQL_NOTES=0 */;

--
-- Table structure for table `aircraft`
--

/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!50503 SET character_set_client = utf8mb4 */;
CREATE TABLE `aircraft` (
  `id` int unsigned NOT NULL AUTO_INCREMENT,
  `registration` varchar(20) NOT NULL,
  `model` varchar(100) NOT NULL,
  `capacity` smallint unsigned NOT NULL,
  PRIMARY KEY (`id`),
  UNIQUE KEY `registration` (`registration`),
  CONSTRAINT `aircraft_chk_1` CHECK ((`capacity` = 180))
) ENGINE=InnoDB AUTO_INCREMENT=2 DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;
/*!40101 SET character_set_client = @saved_cs_client */;

--
-- Dumping data for table `aircraft`
--

LOCK TABLES `aircraft` WRITE;
/*!40000 ALTER TABLE `aircraft` DISABLE KEYS */;
INSERT INTO `aircraft` VALUES (1,'RS-DEMO-01','Boeing 737-800',180);
/*!40000 ALTER TABLE `aircraft` ENABLE KEYS */;
UNLOCK TABLES;

--
-- Table structure for table `aircraft_seats`
--

/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!50503 SET character_set_client = utf8mb4 */;
CREATE TABLE `aircraft_seats` (
  `aircraft_id` int unsigned NOT NULL,
  `seat_number` varchar(4) NOT NULL,
  `seat_row` tinyint unsigned NOT NULL,
  `seat_letter` char(1) NOT NULL,
  PRIMARY KEY (`aircraft_id`,`seat_number`),
  UNIQUE KEY `unique_seat_position` (`aircraft_id`,`seat_row`,`seat_letter`),
  CONSTRAINT `aircraft_seats_ibfk_1` FOREIGN KEY (`aircraft_id`) REFERENCES `aircraft` (`id`),
  CONSTRAINT `aircraft_seats_chk_1` CHECK ((`seat_row` between 1 and 30)),
  CONSTRAINT `aircraft_seats_chk_2` CHECK ((`seat_letter` in (_cp850'A',_cp850'B',_cp850'C',_cp850'D',_cp850'E',_cp850'F')))
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;
/*!40101 SET character_set_client = @saved_cs_client */;

--
-- Dumping data for table `aircraft_seats`
--

LOCK TABLES `aircraft_seats` WRITE;
/*!40000 ALTER TABLE `aircraft_seats` DISABLE KEYS */;
INSERT INTO `aircraft_seats` VALUES (1,'1A',1,'A'),(1,'1B',1,'B'),(1,'1C',1,'C'),(1,'1D',1,'D'),(1,'1E',1,'E'),(1,'1F',1,'F'),(1,'2A',2,'A'),(1,'2B',2,'B'),(1,'2C',2,'C'),(1,'2D',2,'D'),(1,'2E',2,'E'),(1,'2F',2,'F'),(1,'3A',3,'A'),(1,'3B',3,'B'),(1,'3C',3,'C'),(1,'3D',3,'D'),(1,'3E',3,'E'),(1,'3F',3,'F'),(1,'4A',4,'A'),(1,'4B',4,'B'),(1,'4C',4,'C'),(1,'4D',4,'D'),(1,'4E',4,'E'),(1,'4F',4,'F'),(1,'5A',5,'A'),(1,'5B',5,'B'),(1,'5C',5,'C'),(1,'5D',5,'D'),(1,'5E',5,'E'),(1,'5F',5,'F'),(1,'6A',6,'A'),(1,'6B',6,'B'),(1,'6C',6,'C'),(1,'6D',6,'D'),(1,'6E',6,'E'),(1,'6F',6,'F'),(1,'7A',7,'A'),(1,'7B',7,'B'),(1,'7C',7,'C'),(1,'7D',7,'D'),(1,'7E',7,'E'),(1,'7F',7,'F'),(1,'8A',8,'A'),(1,'8B',8,'B'),(1,'8C',8,'C'),(1,'8D',8,'D'),(1,'8E',8,'E'),(1,'8F',8,'F'),(1,'9A',9,'A'),(1,'9B',9,'B'),(1,'9C',9,'C'),(1,'9D',9,'D'),(1,'9E',9,'E'),(1,'9F',9,'F'),(1,'10A',10,'A'),(1,'10B',10,'B'),(1,'10C',10,'C'),(1,'10D',10,'D'),(1,'10E',10,'E'),(1,'10F',10,'F'),(1,'11A',11,'A'),(1,'11B',11,'B'),(1,'11C',11,'C'),(1,'11D',11,'D'),(1,'11E',11,'E'),(1,'11F',11,'F'),(1,'12A',12,'A'),(1,'12B',12,'B'),(1,'12C',12,'C'),(1,'12D',12,'D'),(1,'12E',12,'E'),(1,'12F',12,'F'),(1,'13A',13,'A'),(1,'13B',13,'B'),(1,'13C',13,'C'),(1,'13D',13,'D'),(1,'13E',13,'E'),(1,'13F',13,'F'),(1,'14A',14,'A'),(1,'14B',14,'B'),(1,'14C',14,'C'),(1,'14D',14,'D'),(1,'14E',14,'E'),(1,'14F',14,'F'),(1,'15A',15,'A'),(1,'15B',15,'B'),(1,'15C',15,'C'),(1,'15D',15,'D'),(1,'15E',15,'E'),(1,'15F',15,'F'),(1,'16A',16,'A'),(1,'16B',16,'B'),(1,'16C',16,'C'),(1,'16D',16,'D'),(1,'16E',16,'E'),(1,'16F',16,'F'),(1,'17A',17,'A'),(1,'17B',17,'B'),(1,'17C',17,'C'),(1,'17D',17,'D'),(1,'17E',17,'E'),(1,'17F',17,'F'),(1,'18A',18,'A'),(1,'18B',18,'B'),(1,'18C',18,'C'),(1,'18D',18,'D'),(1,'18E',18,'E'),(1,'18F',18,'F'),(1,'19A',19,'A'),(1,'19B',19,'B'),(1,'19C',19,'C'),(1,'19D',19,'D'),(1,'19E',19,'E'),(1,'19F',19,'F'),(1,'20A',20,'A'),(1,'20B',20,'B'),(1,'20C',20,'C'),(1,'20D',20,'D'),(1,'20E',20,'E'),(1,'20F',20,'F'),(1,'21A',21,'A'),(1,'21B',21,'B'),(1,'21C',21,'C'),(1,'21D',21,'D'),(1,'21E',21,'E'),(1,'21F',21,'F'),(1,'22A',22,'A'),(1,'22B',22,'B'),(1,'22C',22,'C'),(1,'22D',22,'D'),(1,'22E',22,'E'),(1,'22F',22,'F'),(1,'23A',23,'A'),(1,'23B',23,'B'),(1,'23C',23,'C'),(1,'23D',23,'D'),(1,'23E',23,'E'),(1,'23F',23,'F'),(1,'24A',24,'A'),(1,'24B',24,'B'),(1,'24C',24,'C'),(1,'24D',24,'D'),(1,'24E',24,'E'),(1,'24F',24,'F'),(1,'25A',25,'A'),(1,'25B',25,'B'),(1,'25C',25,'C'),(1,'25D',25,'D'),(1,'25E',25,'E'),(1,'25F',25,'F'),(1,'26A',26,'A'),(1,'26B',26,'B'),(1,'26C',26,'C'),(1,'26D',26,'D'),(1,'26E',26,'E'),(1,'26F',26,'F'),(1,'27A',27,'A'),(1,'27B',27,'B'),(1,'27C',27,'C'),(1,'27D',27,'D'),(1,'27E',27,'E'),(1,'27F',27,'F'),(1,'28A',28,'A'),(1,'28B',28,'B'),(1,'28C',28,'C'),(1,'28D',28,'D'),(1,'28E',28,'E'),(1,'28F',28,'F'),(1,'29A',29,'A'),(1,'29B',29,'B'),(1,'29C',29,'C'),(1,'29D',29,'D'),(1,'29E',29,'E'),(1,'29F',29,'F'),(1,'30A',30,'A'),(1,'30B',30,'B'),(1,'30C',30,'C'),(1,'30D',30,'D'),(1,'30E',30,'E'),(1,'30F',30,'F');
/*!40000 ALTER TABLE `aircraft_seats` ENABLE KEYS */;
UNLOCK TABLES;

--
-- Table structure for table `airports`
--

/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!50503 SET character_set_client = utf8mb4 */;
CREATE TABLE `airports` (
  `code` char(3) NOT NULL,
  `name` varchar(100) NOT NULL,
  `city` varchar(100) NOT NULL,
  `time_zone` varchar(64) NOT NULL,
  PRIMARY KEY (`code`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;
/*!40101 SET character_set_client = @saved_cs_client */;

--
-- Dumping data for table `airports`
--

LOCK TABLES `airports` WRITE;
/*!40000 ALTER TABLE `airports` DISABLE KEYS */;
INSERT INTO `airports` VALUES ('CJU','Jeju International Airport','Jeju','Asia/Seoul'),('GMP','Gimpo International Airport','Seoul','Asia/Seoul'),('ICN','Incheon International Airport','Seoul','Asia/Seoul'),('NRT','Narita International Airport','Tokyo','Asia/Tokyo');
/*!40000 ALTER TABLE `airports` ENABLE KEYS */;
UNLOCK TABLES;

--
-- Table structure for table `flight_seats`
--

/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!50503 SET character_set_client = utf8mb4 */;
CREATE TABLE `flight_seats` (
  `flight_id` bigint unsigned NOT NULL,
  `aircraft_id` int unsigned NOT NULL,
  `seat_number` varchar(4) NOT NULL,
  PRIMARY KEY (`flight_id`,`seat_number`),
  KEY `flight_id` (`flight_id`,`aircraft_id`),
  KEY `aircraft_id` (`aircraft_id`,`seat_number`),
  CONSTRAINT `flight_seats_ibfk_1` FOREIGN KEY (`flight_id`, `aircraft_id`) REFERENCES `flights` (`id`, `aircraft_id`),
  CONSTRAINT `flight_seats_ibfk_2` FOREIGN KEY (`aircraft_id`, `seat_number`) REFERENCES `aircraft_seats` (`aircraft_id`, `seat_number`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;
/*!40101 SET character_set_client = @saved_cs_client */;

--
-- Dumping data for table `flight_seats`
--

LOCK TABLES `flight_seats` WRITE;
/*!40000 ALTER TABLE `flight_seats` DISABLE KEYS */;
INSERT INTO `flight_seats` VALUES (1,1,'10A'),(1,1,'10B'),(1,1,'10C'),(1,1,'10D'),(1,1,'10E'),(1,1,'10F'),(1,1,'11A'),(1,1,'11B'),(1,1,'11C'),(1,1,'11D'),(1,1,'11E'),(1,1,'11F'),(1,1,'12A'),(1,1,'12B'),(1,1,'12C'),(1,1,'12D'),(1,1,'12E'),(1,1,'12F'),(1,1,'13A'),(1,1,'13B'),(1,1,'13C'),(1,1,'13D'),(1,1,'13E'),(1,1,'13F'),(1,1,'14A'),(1,1,'14B'),(1,1,'14C'),(1,1,'14D'),(1,1,'14E'),(1,1,'14F'),(1,1,'15A'),(1,1,'15B'),(1,1,'15C'),(1,1,'15D'),(1,1,'15E'),(1,1,'15F'),(1,1,'16A'),(1,1,'16B'),(1,1,'16C'),(1,1,'16D'),(1,1,'16E'),(1,1,'16F'),(1,1,'17A'),(1,1,'17B'),(1,1,'17C'),(1,1,'17D'),(1,1,'17E'),(1,1,'17F'),(1,1,'18A'),(1,1,'18B'),(1,1,'18C'),(1,1,'18D'),(1,1,'18E'),(1,1,'18F'),(1,1,'19A'),(1,1,'19B'),(1,1,'19C'),(1,1,'19D'),(1,1,'19E'),(1,1,'19F'),(1,1,'1A'),(1,1,'1B'),(1,1,'1C'),(1,1,'1D'),(1,1,'1E'),(1,1,'1F'),(1,1,'20A'),(1,1,'20B'),(1,1,'20C'),(1,1,'20D'),(1,1,'20E'),(1,1,'20F'),(1,1,'21A'),(1,1,'21B'),(1,1,'21C'),(1,1,'21D'),(1,1,'21E'),(1,1,'21F'),(1,1,'22A'),(1,1,'22B'),(1,1,'22C'),(1,1,'22D'),(1,1,'22E'),(1,1,'22F'),(1,1,'23A'),(1,1,'23B'),(1,1,'23C'),(1,1,'23D'),(1,1,'23E'),(1,1,'23F'),(1,1,'24A'),(1,1,'24B'),(1,1,'24C'),(1,1,'24D'),(1,1,'24E'),(1,1,'24F'),(1,1,'25A'),(1,1,'25B'),(1,1,'25C'),(1,1,'25D'),(1,1,'25E'),(1,1,'25F'),(1,1,'26A'),(1,1,'26B'),(1,1,'26C'),(1,1,'26D'),(1,1,'26E'),(1,1,'26F'),(1,1,'27A'),(1,1,'27B'),(1,1,'27C'),(1,1,'27D'),(1,1,'27E'),(1,1,'27F'),(1,1,'28A'),(1,1,'28B'),(1,1,'28C'),(1,1,'28D'),(1,1,'28E'),(1,1,'28F'),(1,1,'29A'),(1,1,'29B'),(1,1,'29C'),(1,1,'29D'),(1,1,'29E'),(1,1,'29F'),(1,1,'2A'),(1,1,'2B'),(1,1,'2C'),(1,1,'2D'),(1,1,'2E'),(1,1,'2F'),(1,1,'30A'),(1,1,'30B'),(1,1,'30C'),(1,1,'30D'),(1,1,'30E'),(1,1,'30F'),(1,1,'3A'),(1,1,'3B'),(1,1,'3C'),(1,1,'3D'),(1,1,'3E'),(1,1,'3F'),(1,1,'4A'),(1,1,'4B'),(1,1,'4C'),(1,1,'4D'),(1,1,'4E'),(1,1,'4F'),(1,1,'5A'),(1,1,'5B'),(1,1,'5C'),(1,1,'5D'),(1,1,'5E'),(1,1,'5F'),(1,1,'6A'),(1,1,'6B'),(1,1,'6C'),(1,1,'6D'),(1,1,'6E'),(1,1,'6F'),(1,1,'7A'),(1,1,'7B'),(1,1,'7C'),(1,1,'7D'),(1,1,'7E'),(1,1,'7F'),(1,1,'8A'),(1,1,'8B'),(1,1,'8C'),(1,1,'8D'),(1,1,'8E'),(1,1,'8F'),(1,1,'9A'),(1,1,'9B'),(1,1,'9C'),(1,1,'9D'),(1,1,'9E'),(1,1,'9F'),(2,1,'10A'),(2,1,'10B'),(2,1,'10C'),(2,1,'10D'),(2,1,'10E'),(2,1,'10F'),(2,1,'11A'),(2,1,'11B'),(2,1,'11C'),(2,1,'11D'),(2,1,'11E'),(2,1,'11F'),(2,1,'12A'),(2,1,'12B'),(2,1,'12C'),(2,1,'12D'),(2,1,'12E'),(2,1,'12F'),(2,1,'13A'),(2,1,'13B'),(2,1,'13C'),(2,1,'13D'),(2,1,'13E'),(2,1,'13F'),(2,1,'14A'),(2,1,'14B'),(2,1,'14C'),(2,1,'14D'),(2,1,'14E'),(2,1,'14F'),(2,1,'15A'),(2,1,'15B'),(2,1,'15C'),(2,1,'15D'),(2,1,'15E'),(2,1,'15F'),(2,1,'16A'),(2,1,'16B'),(2,1,'16C'),(2,1,'16D'),(2,1,'16E'),(2,1,'16F'),(2,1,'17A'),(2,1,'17B'),(2,1,'17C'),(2,1,'17D'),(2,1,'17E'),(2,1,'17F'),(2,1,'18A'),(2,1,'18B'),(2,1,'18C'),(2,1,'18D'),(2,1,'18E'),(2,1,'18F'),(2,1,'19A'),(2,1,'19B'),(2,1,'19C'),(2,1,'19D'),(2,1,'19E'),(2,1,'19F'),(2,1,'1A'),(2,1,'1B'),(2,1,'1C'),(2,1,'1D'),(2,1,'1E'),(2,1,'1F'),(2,1,'20A'),(2,1,'20B'),(2,1,'20C'),(2,1,'20D'),(2,1,'20E'),(2,1,'20F'),(2,1,'21A'),(2,1,'21B'),(2,1,'21C'),(2,1,'21D'),(2,1,'21E'),(2,1,'21F'),(2,1,'22A'),(2,1,'22B'),(2,1,'22C'),(2,1,'22D'),(2,1,'22E'),(2,1,'22F'),(2,1,'23A'),(2,1,'23B'),(2,1,'23C'),(2,1,'23D'),(2,1,'23E'),(2,1,'23F'),(2,1,'24A'),(2,1,'24B'),(2,1,'24C'),(2,1,'24D'),(2,1,'24E'),(2,1,'24F'),(2,1,'25A'),(2,1,'25B'),(2,1,'25C'),(2,1,'25D'),(2,1,'25E'),(2,1,'25F'),(2,1,'26A'),(2,1,'26B'),(2,1,'26C'),(2,1,'26D'),(2,1,'26E'),(2,1,'26F'),(2,1,'27A'),(2,1,'27B'),(2,1,'27C'),(2,1,'27D'),(2,1,'27E'),(2,1,'27F'),(2,1,'28A'),(2,1,'28B'),(2,1,'28C'),(2,1,'28D'),(2,1,'28E'),(2,1,'28F'),(2,1,'29A'),(2,1,'29B'),(2,1,'29C'),(2,1,'29D'),(2,1,'29E'),(2,1,'29F'),(2,1,'2A'),(2,1,'2B'),(2,1,'2C'),(2,1,'2D'),(2,1,'2E'),(2,1,'2F'),(2,1,'30A'),(2,1,'30B'),(2,1,'30C'),(2,1,'30D'),(2,1,'30E'),(2,1,'30F'),(2,1,'3A'),(2,1,'3B'),(2,1,'3C'),(2,1,'3D'),(2,1,'3E'),(2,1,'3F'),(2,1,'4A'),(2,1,'4B'),(2,1,'4C'),(2,1,'4D'),(2,1,'4E'),(2,1,'4F'),(2,1,'5A'),(2,1,'5B'),(2,1,'5C'),(2,1,'5D'),(2,1,'5E'),(2,1,'5F'),(2,1,'6A'),(2,1,'6B'),(2,1,'6C'),(2,1,'6D'),(2,1,'6E'),(2,1,'6F'),(2,1,'7A'),(2,1,'7B'),(2,1,'7C'),(2,1,'7D'),(2,1,'7E'),(2,1,'7F'),(2,1,'8A'),(2,1,'8B'),(2,1,'8C'),(2,1,'8D'),(2,1,'8E'),(2,1,'8F'),(2,1,'9A'),(2,1,'9B'),(2,1,'9C'),(2,1,'9D'),(2,1,'9E'),(2,1,'9F'),(3,1,'10A'),(3,1,'10B'),(3,1,'10C'),(3,1,'10D'),(3,1,'10E'),(3,1,'10F'),(3,1,'11A'),(3,1,'11B'),(3,1,'11C'),(3,1,'11D'),(3,1,'11E'),(3,1,'11F'),(3,1,'12A'),(3,1,'12B'),(3,1,'12C'),(3,1,'12D'),(3,1,'12E'),(3,1,'12F'),(3,1,'13A'),(3,1,'13B'),(3,1,'13C'),(3,1,'13D'),(3,1,'13E'),(3,1,'13F'),(3,1,'14A'),(3,1,'14B'),(3,1,'14C'),(3,1,'14D'),(3,1,'14E'),(3,1,'14F'),(3,1,'15A'),(3,1,'15B'),(3,1,'15C'),(3,1,'15D'),(3,1,'15E'),(3,1,'15F'),(3,1,'16A'),(3,1,'16B'),(3,1,'16C'),(3,1,'16D'),(3,1,'16E'),(3,1,'16F'),(3,1,'17A'),(3,1,'17B'),(3,1,'17C'),(3,1,'17D'),(3,1,'17E'),(3,1,'17F'),(3,1,'18A'),(3,1,'18B'),(3,1,'18C'),(3,1,'18D'),(3,1,'18E'),(3,1,'18F'),(3,1,'19A'),(3,1,'19B'),(3,1,'19C'),(3,1,'19D'),(3,1,'19E'),(3,1,'19F'),(3,1,'1A'),(3,1,'1B'),(3,1,'1C'),(3,1,'1D'),(3,1,'1E'),(3,1,'1F'),(3,1,'20A'),(3,1,'20B'),(3,1,'20C'),(3,1,'20D'),(3,1,'20E'),(3,1,'20F'),(3,1,'21A'),(3,1,'21B'),(3,1,'21C'),(3,1,'21D'),(3,1,'21E'),(3,1,'21F'),(3,1,'22A'),(3,1,'22B'),(3,1,'22C'),(3,1,'22D'),(3,1,'22E'),(3,1,'22F'),(3,1,'23A'),(3,1,'23B'),(3,1,'23C'),(3,1,'23D'),(3,1,'23E'),(3,1,'23F'),(3,1,'24A'),(3,1,'24B'),(3,1,'24C'),(3,1,'24D'),(3,1,'24E'),(3,1,'24F'),(3,1,'25A'),(3,1,'25B'),(3,1,'25C'),(3,1,'25D'),(3,1,'25E'),(3,1,'25F'),(3,1,'26A'),(3,1,'26B'),(3,1,'26C'),(3,1,'26D'),(3,1,'26E'),(3,1,'26F'),(3,1,'27A'),(3,1,'27B'),(3,1,'27C'),(3,1,'27D'),(3,1,'27E'),(3,1,'27F'),(3,1,'28A'),(3,1,'28B'),(3,1,'28C'),(3,1,'28D'),(3,1,'28E'),(3,1,'28F'),(3,1,'29A'),(3,1,'29B'),(3,1,'29C'),(3,1,'29D'),(3,1,'29E'),(3,1,'29F'),(3,1,'2A'),(3,1,'2B'),(3,1,'2C'),(3,1,'2D'),(3,1,'2E'),(3,1,'2F'),(3,1,'30A'),(3,1,'30B'),(3,1,'30C'),(3,1,'30D'),(3,1,'30E'),(3,1,'30F'),(3,1,'3A'),(3,1,'3B'),(3,1,'3C'),(3,1,'3D'),(3,1,'3E'),(3,1,'3F'),(3,1,'4A'),(3,1,'4B'),(3,1,'4C'),(3,1,'4D'),(3,1,'4E'),(3,1,'4F'),(3,1,'5A'),(3,1,'5B'),(3,1,'5C'),(3,1,'5D'),(3,1,'5E'),(3,1,'5F'),(3,1,'6A'),(3,1,'6B'),(3,1,'6C'),(3,1,'6D'),(3,1,'6E'),(3,1,'6F'),(3,1,'7A'),(3,1,'7B'),(3,1,'7C'),(3,1,'7D'),(3,1,'7E'),(3,1,'7F'),(3,1,'8A'),(3,1,'8B'),(3,1,'8C'),(3,1,'8D'),(3,1,'8E'),(3,1,'8F'),(3,1,'9A'),(3,1,'9B'),(3,1,'9C'),(3,1,'9D'),(3,1,'9E'),(3,1,'9F');
/*!40000 ALTER TABLE `flight_seats` ENABLE KEYS */;
UNLOCK TABLES;

--
-- Table structure for table `flights`
--

/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!50503 SET character_set_client = utf8mb4 */;
CREATE TABLE `flights` (
  `id` bigint unsigned NOT NULL AUTO_INCREMENT,
  `flight_number` varchar(10) NOT NULL,
  `aircraft_id` int unsigned NOT NULL,
  `origin` char(3) NOT NULL,
  `destination` char(3) NOT NULL,
  `departure_at_utc` datetime NOT NULL,
  `arrival_at_utc` datetime NOT NULL,
  `fare_krw` int unsigned NOT NULL,
  `status` varchar(12) NOT NULL DEFAULT 'scheduled',
  PRIMARY KEY (`id`),
  UNIQUE KEY `unique_departure` (`flight_number`,`departure_at_utc`),
  UNIQUE KEY `flight_aircraft` (`id`,`aircraft_id`),
  KEY `flight_search` (`origin`,`departure_at_utc`),
  KEY `aircraft_id` (`aircraft_id`),
  KEY `destination` (`destination`),
  CONSTRAINT `flights_ibfk_1` FOREIGN KEY (`aircraft_id`) REFERENCES `aircraft` (`id`),
  CONSTRAINT `flights_ibfk_2` FOREIGN KEY (`origin`) REFERENCES `airports` (`code`),
  CONSTRAINT `flights_ibfk_3` FOREIGN KEY (`destination`) REFERENCES `airports` (`code`),
  CONSTRAINT `flights_chk_1` CHECK ((`origin` <> `destination`)),
  CONSTRAINT `flights_chk_2` CHECK ((`arrival_at_utc` > `departure_at_utc`)),
  CONSTRAINT `flights_chk_3` CHECK ((`fare_krw` > 0)),
  CONSTRAINT `flights_chk_4` CHECK ((`status` in (_utf8mb4'scheduled',_utf8mb4'cancelled')))
) ENGINE=InnoDB AUTO_INCREMENT=4 DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;
/*!40101 SET character_set_client = @saved_cs_client */;

--
-- Dumping data for table `flights`
--

LOCK TABLES `flights` WRITE;
/*!40000 ALTER TABLE `flights` DISABLE KEYS */;
INSERT INTO `flights` VALUES (1,'RS101',1,'ICN','NRT','2026-12-17 01:00:00','2026-12-17 03:30:00',200000,'scheduled'),(2,'RS301',1,'NRT','ICN','2026-12-20 04:00:00','2026-12-20 06:30:00',180000,'scheduled'),(3,'RS103',1,'ICN','NRT','2026-12-20 09:00:00','2026-12-20 11:30:00',180000,'scheduled');
/*!40000 ALTER TABLE `flights` ENABLE KEYS */;
UNLOCK TABLES;
/*!40103 SET TIME_ZONE=@OLD_TIME_ZONE */;

/*!40101 SET SQL_MODE=@OLD_SQL_MODE */;
/*!40014 SET FOREIGN_KEY_CHECKS=@OLD_FOREIGN_KEY_CHECKS */;
/*!40014 SET UNIQUE_CHECKS=@OLD_UNIQUE_CHECKS */;
/*!40101 SET CHARACTER_SET_CLIENT=@OLD_CHARACTER_SET_CLIENT */;
/*!40101 SET CHARACTER_SET_RESULTS=@OLD_CHARACTER_SET_RESULTS */;
/*!40101 SET COLLATION_CONNECTION=@OLD_COLLATION_CONNECTION */;
/*!40111 SET SQL_NOTES=@OLD_SQL_NOTES */;

-- Dump completed on 2026-12-10 20:52:49
