-- The role previously called hr_director is now simply hr (only the stored value changes, not the permissions).
UPDATE `employees` SET `role` = 'hr' WHERE `role` = 'hr_director';
