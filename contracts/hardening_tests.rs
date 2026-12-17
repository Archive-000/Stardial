#![cfg(test)]

extern crate std;

use crate::{errors::SplitError, StardialContract, StardialContractClient};
use dx_tooling::validator::run_checks;
use soroban_sdk::{testutils::Address as _, Address, Env};

/// Source code of the contract under test.
const CONTRACT_SOURCE: &str = include_str!("lib.rs");

/// Deliberately insecure contract used to verify the validator.
const INVALID_CONTRACT_SOURCE: &str = r#"
    pub fn claim(env: Env, claimer: Address) {
        // Missing authorization
        let _x = 1;
    }

    pub fn transfer_project_ownership(env: Env, new_owner: Address) {
        // Missing authorization
    }
"#;

#[test]
fn validates_contract_passes_all_hardening_checks() {
    let violations = run_checks(CONTRACT_SOURCE);

    assert!(
        violations.is_empty(),
        "Expected no hardening violations, but found {}:\n{:#?}",
        violations.len(),
        violations
    );
}

#[test]
fn validator_detects_missing_authorization() {
    let violations = run_checks(INVALID_CONTRACT_SOURCE);

    assert_eq!(
        violations.len(),
        2,
        "Expected exactly 2 authorization violations, found {}:\n{:#?}",
        violations.len(),
        violations
    );

    let violations_text = std::format!("{:#?}", violations);

    assert!(
        violations_text.contains("claim"),
        "Expected validator to flag the 'claim' function.\nViolations:\n{}",
        violations_text
    );

    assert!(
        violations_text.contains("transfer_project_ownership"),
        "Expected validator to flag the 'transfer_project_ownership' function.\nViolations:\n{}",
        violations_text
    );
}

#[test]
fn validator_returns_no_false_positives_for_valid_contract() {
    let violations = run_checks(CONTRACT_SOURCE);

    assert!(
        violations.is_empty(),
        "Validator reported unexpected violations:\n{:#?}",
        violations
    );
}

// ============================================================
//  CT-043: max-collaborators LOWER-BOUND REJECTION
// ============================================================

#[test]
fn max_collaborators_lower_bound_rejects_values_below_two() {
    let env = Env::default();
    env.mock_all_auths();

    let contract_id = env.register_contract(None, StardialContract);
    let client = StardialContractClient::new(&env, &contract_id);
    let admin = Address::generate(&env);
    client.set_admin(&admin);

    assert_eq!(
        client.try_set_max_collaborators(&admin, &0),
        Err(Ok(SplitError::InvalidMaxCollaborators))
    );
    assert_eq!(
        client.try_set_max_collaborators(&admin, &1),
        Err(Ok(SplitError::InvalidMaxCollaborators))
    );
}

// ============================================================
//  CT-044: max-collaborators UPPER-BOUND REJECTION
// ============================================================

#[test]
fn max_collaborators_upper_bound_rejects_values_above_200() {
    let env = Env::default();
    env.mock_all_auths();

    let contract_id = env.register_contract(None, StardialContract);
    let client = StardialContractClient::new(&env, &contract_id);
    let admin = Address::generate(&env);
    client.set_admin(&admin);

    assert_eq!(
        client.try_set_max_collaborators(&admin, &201),
        Err(Ok(SplitError::InvalidMaxCollaborators))
    );
    assert_eq!(
        client.try_set_max_collaborators(&admin, &1000),
        Err(Ok(SplitError::InvalidMaxCollaborators))
    );
}

#[test]
fn max_collaborators_exactly_at_configured_boundary_is_accepted() {
    let env = Env::default();
    env.mock_all_auths();

    let contract_id = env.register_contract(None, StardialContract);
    let client = StardialContractClient::new(&env, &contract_id);
    let admin = Address::generate(&env);
    client.set_admin(&admin);

    client.set_max_collaborators(&admin, &200);
    assert_eq!(client.get_max_collaborators(), 200);
}
