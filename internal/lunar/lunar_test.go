package lunar

import "testing"

func TestFromSolar(t *testing.T) {
	cases := []struct {
		d, m, y int
		want    Date
	}{
		{17, 2, 2026, Date{1, 1, 2026, false}},   // Tết Bính Ngọ
		{29, 1, 2025, Date{1, 1, 2025, false}},   // Tết Ất Tỵ
		{3, 12, 2026, Date{25, 10, 2026, false}}, // same as the calendar app shows
		{25, 5, 2025, Date{28, 4, 2025, false}},
		{25, 7, 2025, Date{1, 6, 2025, true}}, // 2025 has a leap 6th month
	}
	for _, c := range cases {
		if got := FromSolar(c.d, c.m, c.y); got != c.want {
			t.Errorf("%d/%d/%d = %+v, want %+v", c.d, c.m, c.y, got, c.want)
		}
	}
}
