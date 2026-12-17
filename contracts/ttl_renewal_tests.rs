#![cfg(test)]

use crate::{Collaborator, StardialContract, StardialContractClient};
use soroban_sdk::{
    testutils::{Address as _, Ledger},
    vec, Address, Env, String, Symbol, Vec,
};

struct TtlFixture<'a> {
    client: StardialContractClient<'a>,
    project_id: Symbol,
    alice: Address,
}

fn fixture<'a>(env: &'a Env, name: &str) -> TtlFixture<'a> {
    env.mock_all_auths();

    let token = Address::generate(env);
    let contract_id = env.register_contract(None, StardialContract);
    let client = StardialContractClient::new(env, &contract_id);

    let owner = Address::generate(env);
    let alice = Address::generate(env);
    let bob = Address::generate(env);

    let collabs: Vec<Collaborator> = vec![
        env,
        Collaborator {
            address: alice.clone(),
            alias: String::from_str(env, "Alice"),
            basis_points: 5000,
        },
        Collaborator {
            address: bob,
            alias: String::from_str(env, "Bob"),
            basis_points: 5000,
        },
    ];

    let project_id = Symbol::new(env, name);
    client.create_project(
        &owner,
        &project_id,
        &String::from_str(env, "TTL Project"),
        &String::from_str(env, "music"),
        &token,
        &collabs,
    );

    TtlFixture {
        client,
        project_id,
        alice,
    }
}

#[test]
fn test_get_claimable_without_funds_returns_zero_and_does_not_mutate_balance() {
    let env = Env::default();
    let f = fixture(&env, "ttl_claimable_zero");

    let balance_before = f.client.get_balance(&f.project_id);
    let info = f.client.get_claimable(&f.project_id, &f.alice);

    assert_eq!(info.claimed, 0);
    assert_eq!(info.distribution_round, 0);
    assert_eq!(info.last_claim_amount, 0);
    assert_eq!(f.client.get_balance(&f.project_id), balance_before);
    assert_eq!(balance_before, 0);
}

#[test]
fn test_reading_project_refreshes_project_ttl() {
    let env = Env::default();
    let f = fixture(&env, "ttl_read_refresh");

    env.ledger().with_mut(|info| info.sequence_number += 60_000);
    assert!(f.client.get_project(&f.project_id).is_some());

    env.ledger().with_mut(|info| info.sequence_number += 50_000);
    assert!(f.client.get_project(&f.project_id).is_some());
}
