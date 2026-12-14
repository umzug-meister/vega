ALTER TABLE `order`
  ADD COLUMN `statisticsIsRoot` BOOLEAN NULL,
  ADD COLUMN `statisticsCaptured` BOOLEAN NOT NULL DEFAULT false;

CREATE TABLE `orderSourceDaily` (
  `day` VARCHAR(10) NOT NULL,
  `source` VARCHAR(32) NOT NULL,
  `count` INTEGER NOT NULL,
  PRIMARY KEY (`day`, `source`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

CREATE TABLE `orderSourceStatisticsState` (
  `id` INTEGER NOT NULL,
  `firstRunAt` DATETIME(3) NULL,
  `lastSuccessfulAt` DATETIME(3) NULL,
  `lastScheduledDay` VARCHAR(10) NULL,
  PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

INSERT INTO `orderSourceStatisticsState` (`id`) VALUES (1);
