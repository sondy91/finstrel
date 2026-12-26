package database

import (
	"database/sql"
	"finstrel/internal/models"
	"fmt"
	"strings"
)

// SaveCategoryInGroup changes organization without changing existing budget
// defaults or transaction references. New categories inherit their group's type.
func SaveCategoryInGroup(id int64, name string, groupID *int64) (models.Category, error) {
	category := models.Category{}
	name = strings.TrimSpace(name)
	if id < 0 || name == "" || (groupID != nil && *groupID <= 0) {
		return category, fmt.Errorf("enter a category name and choose a valid group")
	}
	if id == 0 && groupID == nil {
		return category, fmt.Errorf("choose a group for the new category")
	}
	tx, err := GetDB().Begin()
	if err != nil {
		return category, err
	}
	defer tx.Rollback()
	// Write first so concurrent saves cannot interrupt a deferred lock upgrade.
	if id == 0 {
		result, err := tx.Exec(`INSERT INTO categories(name,type,default_amount) SELECT ?,type,0 FROM category_groups WHERE id=?`, name, *groupID)
		if err != nil {
			return category, err
		}
		if count, _ := result.RowsAffected(); count != 1 {
			return category, fmt.Errorf("this group was removed; choose another group")
		}
		id, err = result.LastInsertId()
		if err != nil {
			return category, err
		}
	} else {
		result, err := tx.Exec(`UPDATE categories SET name=?,parent_category_id=NULL WHERE id=?`, name, id)
		if err != nil {
			return category, err
		}
		if count, _ := result.RowsAffected(); count != 1 {
			return category, sql.ErrNoRows
		}
	}
	if err := tx.QueryRow(`SELECT id,name,type,default_amount FROM categories WHERE id=?`, id).Scan(&category.ID, &category.Name, &category.Type, &category.DefaultAmount); err != nil {
		return category, err
	}
	if groupID != nil {
		var kind string
		if err := tx.QueryRow(`SELECT type FROM category_groups WHERE id=?`, *groupID).Scan(&kind); err != nil {
			return category, fmt.Errorf("this group was removed; choose another group")
		}
		if kind != category.Type {
			return category, fmt.Errorf("choose a group with the same income or expense type")
		}
	}
	if _, err := tx.Exec(`DELETE FROM category_group_members WHERE category_id=?`, id); err != nil {
		return category, err
	}
	if groupID != nil {
		if _, err := tx.Exec(`INSERT INTO category_group_members(category_id,group_id) VALUES(?,?)`, id, *groupID); err != nil {
			return category, err
		}
	}
	return category, tx.Commit()
}

func GetCategoryGroups() ([]models.CategoryGroup, error) {
	rows, err := GetDB().Query(`SELECT g.id,g.name,g.type,COALESCE(m.category_id,0) FROM category_groups g LEFT JOIN category_group_members m ON m.group_id=g.id ORDER BY g.name,g.id,m.category_id`)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	groups := []models.CategoryGroup{}
	for rows.Next() {
		var group models.CategoryGroup
		var categoryID int64
		if err := rows.Scan(&group.ID, &group.Name, &group.Type, &categoryID); err != nil {
			return nil, err
		}
		if len(groups) == 0 || groups[len(groups)-1].ID != group.ID {
			group.CategoryIDs = []int64{}
			groups = append(groups, group)
		}
		if categoryID != 0 {
			groups[len(groups)-1].CategoryIDs = append(groups[len(groups)-1].CategoryIDs, categoryID)
		}
	}
	return groups, rows.Err()
}

func SaveCategoryGroup(group models.CategoryGroup) (models.CategoryGroup, error) {
	group.Name = strings.TrimSpace(group.Name)
	if group.ID < 0 || group.Name == "" || (group.Type != "Income" && group.Type != "Expense") {
		return group, fmt.Errorf("enter a group name and choose Income or Expense")
	}
	tx, err := GetDB().Begin()
	if err != nil {
		return group, err
	}
	defer tx.Rollback()
	if group.ID == 0 {
		res, err := tx.Exec(`INSERT INTO category_groups(name,type) VALUES(?,?)`, group.Name, group.Type)
		if err != nil {
			return group, err
		}
		group.ID, err = res.LastInsertId()
		if err != nil {
			return group, err
		}
	} else {
		res, err := tx.Exec(`UPDATE category_groups SET name=?,type=? WHERE id=?`, group.Name, group.Type, group.ID)
		if err != nil {
			return group, err
		}
		if count, _ := res.RowsAffected(); count != 1 {
			return group, fmt.Errorf("group no longer exists")
		}
	}
	if _, err := tx.Exec(`DELETE FROM category_group_members WHERE group_id=?`, group.ID); err != nil {
		return group, err
	}
	for _, id := range group.CategoryIDs {
		var kind string
		if err := tx.QueryRow(`SELECT type FROM categories WHERE id=?`, id).Scan(&kind); err != nil {
			return group, err
		}
		if kind != group.Type {
			return group, fmt.Errorf("group categories must have the same income or expense type")
		}
		if _, err := tx.Exec(`INSERT INTO category_group_members(category_id,group_id) VALUES(?,?) ON CONFLICT(category_id) DO UPDATE SET group_id=excluded.group_id`, id, group.ID); err != nil {
			return group, err
		}
	}
	return group, tx.Commit()
}

func DeleteCategoryGroup(id int64) error {
	_, err := GetDB().Exec(`DELETE FROM category_groups WHERE id=?`, id)
	return err
}
