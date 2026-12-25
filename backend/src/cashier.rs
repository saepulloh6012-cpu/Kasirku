//! What a cashier may change: add sales and receivable payments, lower stock by what was sold,
//! and manage drafts. Everything else must stay as the server has it.
use serde_json::{Map, Value};

use crate::db::Snapshot;

fn list<'a>(state: &'a Map<String, Value>, key: &str) -> &'a [Value] {
    state.get(key).and_then(Value::as_array).map_or(&[], Vec::as_slice)
}
fn id(v: &Value) -> String {
    match v.get("id") {
        Some(Value::String(s)) => s.clone(),
        other => other.map(Value::to_string).unwrap_or_default(),
    }
}
fn number(v: &Value, key: &str) -> f64 {
    v.get(key).and_then(Value::as_f64).unwrap_or(0.0)
}
fn without(v: &Value, keys: &[&str]) -> Value {
    let mut v = v.clone();
    if let Some(map) = v.as_object_mut() {
        keys.iter().for_each(|k| {
            map.remove(*k);
        });
    }
    v
}

/// The app fills `costSnapshot` into old sale lines on load; that is not an edit.
fn sale_body(sale: &Value, old: &Value) -> Value {
    let mut v = without(sale, &["payments", "status"]);
    let old_items = old.get("items").and_then(Value::as_array);
    if let (Some(items), Some(old_items)) = (v.get_mut("items").and_then(Value::as_array_mut), old_items) {
        for (item, before) in items.iter_mut().zip(old_items) {
            if before.get("costSnapshot").is_none() && before.get("cost").is_none() {
                *item = without(item, &["costSnapshot", "costEstimated"]);
            }
        }
    }
    v
}

pub fn allowed(current: &Snapshot, next: &Snapshot, user: &str) -> bool {
    if current.pos_store != next.pos_store || current.pos_cashier != next.pos_cashier {
        return false;
    }
    let (Some(old), Some(new)) = (&current.pos_state, &next.pos_state) else {
        return false;
    };
    if list(old, "purchaseHistory") != list(new, "purchaseHistory") {
        return false;
    }

    let (old_sales, new_sales) = (list(old, "sales"), list(new, "sales"));
    let Some(added) = new_sales.len().checked_sub(old_sales.len()) else {
        return false;
    };
    // New sales are prepended; the older ones keep their order and content.
    for (before, after) in old_sales.iter().zip(&new_sales[added..]) {
        let paid = |v: &Value| v.get("payments").and_then(Value::as_array).cloned().unwrap_or_default();
        let (p0, p1) = (paid(before), paid(after));
        if sale_body(before, before) != sale_body(after, before)
            || !p1.starts_with(&p0)
            || p1[p0.len()..].iter().any(|p| {
                number(p, "amount") <= 0.0 || p.get("by").and_then(Value::as_str) != Some(user)
            })
        {
            return false;
        }
    }

    let mut sold = std::collections::HashMap::<String, f64>::new();
    for sale in &new_sales[..added] {
        if sale.get("cashier").and_then(Value::as_str) != Some(user) || number(sale, "total") < 0.0 {
            return false;
        }
        for item in sale.get("items").and_then(Value::as_array).into_iter().flatten() {
            let qty = number(item, "qty");
            if qty <= 0.0 {
                return false;
            }
            *sold.entry(id(item)).or_default() += qty;
        }
    }

    let (old_products, new_products) = (list(old, "products"), list(new, "products"));
    old_products.len() == new_products.len()
        && old_products.iter().zip(new_products).all(|(before, after)| {
            let unlimited = before.get("unlimited").and_then(Value::as_bool) == Some(true);
            let used = if unlimited { 0.0 } else { sold.get(&id(before)).copied().unwrap_or(0.0) };
            without(before, &["stock"]) == without(after, &["stock"])
                && (number(before, "stock") - used - number(after, "stock")).abs() < 1e-6
        })
}

#[cfg(test)]
mod tests {
    use super::*;
    use serde_json::json;

    fn snapshot(payments: Value) -> Snapshot {
        let state = json!({"products": [], "sales": [{"id": "T1", "total": 1000, "payments": payments}]});
        Snapshot {
            pos_state: state.as_object().cloned(),
            ..Default::default()
        }
    }

    #[test]
    fn a_new_payment_must_carry_the_cashiers_name() {
        let before = snapshot(json!([]));
        let pay = |p: Value| allowed(&before, &snapshot(json!([p])), "ani");
        assert!(pay(json!({"amount": 500, "by": "ani"})));
        assert!(!pay(json!({"amount": 500})));
        assert!(!pay(json!({"amount": 500, "by": "budi"})));
    }
}
