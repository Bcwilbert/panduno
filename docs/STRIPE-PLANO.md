# Plano Stripe (gerado pelo planner oficial da Stripe em 27/11/2026)

Contexto informado: SaaS B2B brasileiro para restaurantes, cobrança em BRL, planos mensais (talvez anuais), Premium com 7 dias grátis e depois cobrança automática, acesso liberado e bloqueado por webhook, checkout simples (cartão, Apple Pay, Google Pay; Pix depois), Invoicing para contratos especiais, Connect só no futuro.

Escolhas feitas nas árvores de decisão: Checkout hospedado (redirect), preço fixo por plano, trial coletando cartão no cadastro, Customer Portal padrão para o cliente se autogerenciar, recuperação automática de falhas (Smart Retries), sem imposto via Stripe (a nota fiscal brasileira é emitida fora da Stripe), faturas manuais com marca e pagas na página hospedada, conciliação pelo painel.

Fora do planner, e a resolver por nós: emissão de NFS-e (Stripe não emite nota no Brasil), Pix recorrente (Stripe não tem; avaliar Asaas se fizer falta) e Connect (só se os restaurantes forem receber pagamentos pelo Panduno).

---

# Create a subscription with Hosted Checkout

Set up recurring subscription billing with hosted Checkout by defining a product and recurring price, creating a subscription Checkout Session, and handling lifecycle webhooks.

This integration covers the required hosted Checkout subscription path: create a product and recurring price, create a Checkout Session in subscription mode, redirect the customer to Checkout, and handle lifecycle webhooks to provision and maintain access. Optional customer-record, promotion-code, and post-checkout retrieval paths are intentionally omitted.

## Configuration

### Settings
Settings are integration choices that often become constants in the integrator's code. Changing one can change what product is being sold or how the integration behaves.

_No settings defined._

### Parameters
Parameters are variables gathered from the user or application for each run—for example, including the customer's email address when creating each payment.

- Product Description (`integration-config:product_description`, string): Description of the subscription product
- Product name (`integration-config:product_name`, string): Name of the subscription product.
- Currency (`integration-config:currency`, string): Three-letter ISO currency code for subscription pricing.
- Billing interval (`integration-config:billing_interval`, enum): Recurring billing frequency.
- Subscription price (`integration-config:unit_amount`, string): Price in the smallest currency unit, such as cents for USD.
- Cancel URL (`integration-config:cancel_url`, string): URL to redirect to if the customer cancels Checkout.
- Success URL (`integration-config:success_url`, string): URL to redirect to after successful Checkout completion.

## Steps

API calls use curl for standardization, but your language's SDK is the preferred way of expressing all API calls.

### 1. Define the subscription product and recurring price

Create the product and recurring price that customers subscribe to.

Step parameter bindings (authored; not evaluated):

```
{
  "unit_amount": "${blueprint_params.integration-config:unit_amount}",
  "billing_interval": "${blueprint_params.integration-config:billing_interval}",
  "currency": "${blueprint_params.integration-config:currency}",
  "product_name": "${blueprint_params.integration-config:product_name}",
  "product_description": "${blueprint_params.integration-config:product_description}"
}
```

Step outputs (reference as `${step.subscription-billing-checkout--create-product-and-price:name}`):

```
[
  {
    "name": "create-price_id",
    "source": "${node.subscription-billing-checkout--create-product-and-price--create-price:id}"
  }
]
```

#### 1.1 Create a subscription product

Node key: `subscription-billing-checkout--create-product-and-price--create-product`

Create the product that represents the subscription offering.

Request key: `create-product`

```
POST /v1/products
  -d '{"name":"${params:product_name}","description":"${params:product_description}"}'
```

#### 1.2 Create a recurring price

Node key: `subscription-billing-checkout--create-product-and-price--create-price`

Create the recurring price used by Checkout to start the subscription.

Request key: `create-price`

```
POST /v1/prices
  -d '{"product":"${node.subscription-billing-checkout--create-product-and-price--create-product:id}","unit_amount":"${params:unit_amount}","currency":"${params:currency}","recurring":{"interval":"${params:billing_interval}"}}'
```

### 2. Create a subscription Checkout Session

Create a hosted Checkout Session in subscription mode, then direct the customer to its URL.

Step parameter bindings (authored; not evaluated):

```
{
  "success_url": "${blueprint_params.integration-config:success_url}",
  "cancel_url": "${blueprint_params.integration-config:cancel_url}",
  "create-price_id": "${step.subscription-billing-checkout--create-product-and-price:create-price_id}"
}
```

Step outputs (reference as `${step.subscription-billing-checkout--checkout-session:name}`):

```
[
  {
    "name": "create-checkout-session_id",
    "source": "${node.subscription-billing-checkout--checkout-session--create-checkout-session:id}"
  }
]
```

#### 2.1 Create a Checkout Session

Node key: `subscription-billing-checkout--checkout-session--create-checkout-session`

Add a checkout button to your website that calls a server-side endpoint to create a Checkout Session. When clicked, create a hosted Checkout Session that creates a subscription when the customer completes payment.

Request key: `create-checkout-session`

```
POST /v1/checkout/sessions
  -d '{"mode":"subscription","line_items":[{"price":"${params:create-price_id}","quantity":1}],"success_url":"${params:success_url}","cancel_url":"${params:cancel_url}","ui_mode":"hosted"}'
```

#### 2.2 Complete Checkout

Node key: `subscription-billing-checkout--checkout-session--redirect-to-checkout`

Direct the customer to the Checkout Session URL to enter payment details and start the subscription.

Redirect the customer to the URL returned by the Checkout Session.

Complete Checkout

Redirect your user to the following URL: `${node.subscription-billing-checkout--checkout-session--create-checkout-session:url}`. It is short-lived. Long-lived links, like those included in emails, should go to an endpoint you control; create a fresh redirect link there on demand.

### 3. Handle subscription lifecycle webhooks

Process webhook events to provision access, confirm successful renewals, and respond to failed payments. In production, set up a webhook endpoint and subscribe to the following event types.

Step parameter bindings (authored; not evaluated):

```
{
  "create-checkout-session_id": "${step.subscription-billing-checkout--checkout-session:create-checkout-session_id}"
}
```

#### 3.1 Handle Checkout completion

Node key: `subscription-billing-checkout--handle-webhooks--checkout-completed-webhook`

On checkout.session.completed, provision access and persist the subscription identifier from the event payload.

- Event: `checkout.session.completed`

Event matching requirements:

```
{
  "objectId": "${params:create-checkout-session_id}",
  "eventPayloadType": "snapshot"
}
```

Make sure to verify events came from Stripe; our SDKs can do it easily with a webhook signing key.

#### 3.2 Handle successful recurring payments

Node key: `subscription-billing-checkout--handle-webhooks--invoice-paid-webhook`

On invoice.paid, confirm that recurring billing succeeded and maintain access. Continue to provision each month (if billing monthly) as you receive invoice.paid events.

- Event: `invoice.paid`

Event matching requirements:

```
{
  "eventPayloadType": "snapshot",
  "onApiRequest": {
    "chapterKey": "subscription-billing-checkout--checkout-session",
    "nodeKey": "subscription-billing-checkout--checkout-session--create-checkout-session",
    "fixtureKey": "create-checkout-session"
  }
}
```

Make sure to verify events came from Stripe; our SDKs can do it easily with a webhook signing key.

#### 3.3 Handle failed payments

Node key: `subscription-billing-checkout--handle-webhooks--listen-invoice-payment-failed`

On invoice.payment_failed, notify the customer, send them to the customer portal to update their payment method, and apply the integration's failed-payment policy.

- Event: `invoice.payment_failed`

Event matching requirements:

```
{
  "eventPayloadType": "snapshot",
  "onApiRequest": {
    "chapterKey": "subscription-billing-checkout--checkout-session",
    "nodeKey": "subscription-billing-checkout--checkout-session--create-checkout-session",
    "fixtureKey": "create-checkout-session"
  }
}
```

Make sure to verify events came from Stripe; our SDKs can do it easily with a webhook signing key.


---

# Create a free trial offer for a new subscription

Create a zero-cost trial offer and attach it to a new flexible-billing subscription for an Accounts v2 customer account.

This Blueprint creates a zero-cost trial offer and attaches it to a new subscription. It expects a pre-existing Accounts v2 account with its customer configuration enabled and uses customer_account instead of a Customers v1 customer.

## Configuration

### Settings
Settings are integration choices that often become constants in the integrator's code. Changing one can change what product is being sold or how the integration behaves.

_No settings defined._

### Parameters
Parameters are variables gathered from the user or application for each run—for example, including the customer's email address when creating each payment.

- Currency (`trial-offer-configuration:currency`, string): Three-letter ISO currency code.
- Recurring interval (`trial-offer-configuration:recurring_interval`, enum): Recurring billing interval for the subscription.
- Regular price amount (`trial-offer-configuration:regular_price_amount`, string): Amount in the currency's smallest unit charged after the free trial.
- Trial duration (recurring intervals) (`trial-offer-configuration:trial_duration_iterations`, string): Number of recurring billing intervals in the free trial.
- Product name (`product-configuration:product_name`, string): Name of the subscription product.
- Account ID (`account-info:account_id`, string): Existing Accounts v2 account ID used as the Billing customer (acct_*).

## Steps

API calls use curl for standardization, but your language's SDK is the preferred way of expressing all API calls.

### 1. Create prices for the trial offer

Create the zero-cost trial price and the recurring price that applies after the trial ends.

Step parameter bindings (authored; not evaluated):

```
{
  "regular_price_amount": "${blueprint_params.trial-offer-configuration:regular_price_amount}",
  "product_name": "${blueprint_params.product-configuration:product_name}",
  "recurring_interval": "${blueprint_params.trial-offer-configuration:recurring_interval}",
  "currency": "${blueprint_params.trial-offer-configuration:currency}"
}
```

Step outputs (reference as `${step.free-trial-offer-for-new-subscription--create-prices:name}`):

```
[
  {
    "name": "create-regular-price_id",
    "source": "${node.free-trial-offer-for-new-subscription--create-prices--create-regular-price:id}"
  },
  {
    "name": "create-free-trial-price_id",
    "source": "${node.free-trial-offer-for-new-subscription--create-prices--create-free-trial-price:id}"
  }
]
```

#### 1.1 Create free-trial price

Node key: `free-trial-offer-for-new-subscription--create-prices--create-free-trial-price`

Create the zero-cost recurring price used during the trial.

Request key: `create-free-trial-price`

```
POST /v1/prices
  -d '{"recurring":{"interval":"${params:recurring_interval}"},"unit_amount":0,"currency":"${params:currency}","product_data":{"name":"${params:product_name} Trial"}}'
```

#### 1.2 Create regular recurring price

Node key: `free-trial-offer-for-new-subscription--create-prices--create-regular-price`

Create the recurring price applied after the free trial.

Request key: `create-regular-price`

```
POST /v1/prices
  -d '{"recurring":{"interval":"${params:recurring_interval}"},"unit_amount":"${params:regular_price_amount}","currency":"${params:currency}","product_data":{"name":"${params:product_name}"}}'
```

### 2. Create a trial offer via API

Create a trial offer with a relative duration and a transition to the regular price.

Step parameter bindings (authored; not evaluated):

```
{
  "trial_duration_iterations": "${blueprint_params.trial-offer-configuration:trial_duration_iterations}",
  "create-regular-price_id": "${step.free-trial-offer-for-new-subscription--create-prices:create-regular-price_id}",
  "create-free-trial-price_id": "${step.free-trial-offer-for-new-subscription--create-prices:create-free-trial-price_id}"
}
```

Step outputs (reference as `${step.free-trial-offer-for-new-subscription--create-trial-offer:name}`):

```
[
  {
    "name": "create-free-trial-offer_id",
    "source": "${node.free-trial-offer-for-new-subscription--create-trial-offer--create-free-trial-offer:id}"
  }
]
```

#### 2.1 Create free trial offer

Node key: `free-trial-offer-for-new-subscription--create-trial-offer--create-free-trial-offer`

Create the free trial offer using the zero-cost trial price and the post-trial transition price.

Request key: `create-free-trial-offer`

```
POST /v1/product_catalog/trial_offers
  -d '{"duration":{"type":"relative","relative":{"iterations":"${params:trial_duration_iterations}"}},"end_behavior":{"transition":{"price":"${params:create-regular-price_id}"}},"price":"${params:create-free-trial-price_id}"}'
```

### 3. Attach a trial offer to a new subscription via API

Attach the offer to a new subscription. The existing Accounts v2 account is passed as customer_account, rather than creating or using a Customers v1 object.

Step parameter bindings (authored; not evaluated):

```
{
  "account_id": "${blueprint_params.account-info:account_id}",
  "create-free-trial-offer_id": "${step.free-trial-offer-for-new-subscription--create-trial-offer:create-free-trial-offer_id}"
}
```

#### 3.1 Create new subscription with free trial offer

Node key: `free-trial-offer-for-new-subscription--create-subscription--create-subscription-with-free-trial`

Create a flexible-billing subscription for the Accounts v2 customer account with the trial offer attached.

Request key: `create-subscription-with-free-trial`

```
POST /v1/subscriptions
  -d '{"billing_mode":{"type":"flexible"},"customer_account":"${params:account_id}","items":[{"current_trial":{"trial_offer":"${params:create-free-trial-offer_id}"},"quantity":1}]}'
```


---

# Set up Customer Portal integration

Configure Stripe's customer portal, create authenticated Accounts v2 portal sessions, handle portal-driven billing changes, and launch safely.

## Configuration

### Settings
Settings are integration choices that often become constants in the integrator's code. Changing one can change what product is being sold or how the integration behaves.

_No settings defined._

### Parameters
Parameters are variables gathered from the user or application for each run—for example, including the customer's email address when creating each payment.

- Return URL (`integration-config:return_url`, string): URL to which customers return after leaving the portal. Set this when a Dashboard default return URL is not configured.
- Customer Account ID (`runtime-params:customer_account_id`, string): The Accounts v2 customer-configured account identifier for the authenticated customer.

## Steps

API calls use curl for standardization, but your language's SDK is the preferred way of expressing all API calls.

### 1. Configure the customer portal

Define the portal features customers can use in Stripe. If you want to allow customers to upgrade, downgrade, or change the quantities of their subscriptions, you must configure the products and prices that the portal can offer.

Step outputs (reference as `${step.customer-portal-integration-accounts-v2--configure-portal:name}`):

```
[
  {
    "name": "configure-portal-settings_id",
    "source": "${node.customer-portal-integration-accounts-v2--configure-portal--configure-portal-settings:id}"
  }
]
```

#### 1.1 Configure portal settings

Node key: `customer-portal-integration-accounts-v2--configure-portal--configure-portal-settings`

Create a portal configuration to define what features are available in the portal. You can reuse the configuration across sessions.

Request key: `create-portal-configuration`

```
POST /v1/billing_portal/configurations
  -d '{"features":{"invoice_history":{"enabled":"true"},"payment_method_update":{"enabled":"true"},"subscription_cancel":{"enabled":"true"}}}'
```

### 2. Create a portal session and redirect the customer

After authenticating the user in your application, create a short-lived portal session on your server and redirect the user to its URL.

Step parameter bindings (authored; not evaluated):

```
{
  "return_url": "${blueprint_params.integration-config:return_url}",
  "customer_account_id": "${blueprint_params.runtime-params:customer_account_id}",
  "configure-portal-settings_id": "${step.customer-portal-integration-accounts-v2--configure-portal:configure-portal-settings_id}"
}
```

#### 2.1 Create a portal session

Node key: `customer-portal-integration-accounts-v2--create-portal-session--create-session`

When a customer wants to manage their billing or invoicing, create a new portal session and redirect them to the session’s url.

Request key: `create-session-request`

```
POST /v1/billing_portal/sessions
  -d '{"customer_account":"${params:customer_account_id}","return_url":"${params:return_url}","configuration":"${params:configure-portal-settings_id}"}'
```

#### 2.2 Redirect the customer to the portal

Node key: `customer-portal-integration-accounts-v2--create-portal-session--redirect-to-portal`

Redirect the authenticated customer to the short-lived URL returned by the portal-session request.

Use the URL immediately in the authenticated browser flow.

Redirect the customer to the portal

Redirect your user to the following URL: `${node.customer-portal-integration-accounts-v2--create-portal-session--create-session:url}`. It is short-lived. Long-lived links, like those included in emails, should go to an endpoint you control; create a fresh redirect link there on demand.

### 3. Handle portal-driven billing changes

Register server-side webhook handlers so your application stays synchronized when customers change subscriptions or payment methods in the portal.

#### 3.1 Handle subscription updates

Node key: `customer-portal-integration-accounts-v2--handle-webhooks--subscription-updated-webhook`

Synchronize subscription upgrades, downgrades, quantity changes, and scheduled cancellations in your application.

- Event: `customer.subscription.updated`

Event matching requirements:

```
{
  "eventPayloadType": "snapshot",
  "onApiRequest": {
    "chapterKey": "customer-portal-integration-accounts-v2--create-portal-session",
    "nodeKey": "customer-portal-integration-accounts-v2--create-portal-session--create-session",
    "fixtureKey": "create-session-request"
  }
}
```

Make sure to verify events came from Stripe; our SDKs can do it easily with a webhook signing key.

#### 3.2 Handle subscription cancellations

Node key: `customer-portal-integration-accounts-v2--handle-webhooks--subscription-deleted-webhook`

Revoke or adjust product access when a subscription cancellation becomes effective.

- Event: `customer.subscription.deleted`

Event matching requirements:

```
{
  "eventPayloadType": "snapshot",
  "onApiRequest": {
    "chapterKey": "customer-portal-integration-accounts-v2--create-portal-session",
    "nodeKey": "customer-portal-integration-accounts-v2--create-portal-session--create-session",
    "fixtureKey": "create-session-request"
  }
}
```

Make sure to verify events came from Stripe; our SDKs can do it easily with a webhook signing key.

#### 3.3 Handle payment method additions

Node key: `customer-portal-integration-accounts-v2--handle-webhooks--payment-method-attached-webhook`

Synchronize a payment method added through the portal when your application stores or displays that state.

- Event: `payment_method.attached`

Event matching requirements:

```
{
  "eventPayloadType": "snapshot",
  "onApiRequest": {
    "chapterKey": "customer-portal-integration-accounts-v2--create-portal-session",
    "nodeKey": "customer-portal-integration-accounts-v2--create-portal-session--create-session",
    "fixtureKey": "create-session-request"
  }
}
```

Make sure to verify events came from Stripe; our SDKs can do it easily with a webhook signing key.

#### 3.4 Handle payment method removals

Node key: `customer-portal-integration-accounts-v2--handle-webhooks--payment-method-detached-webhook`

Synchronize a payment method removed through the portal when your application stores or displays that state.

- Event: `payment_method.detached`

Event matching requirements:

```
{
  "eventPayloadType": "snapshot",
  "onApiRequest": {
    "chapterKey": "customer-portal-integration-accounts-v2--create-portal-session",
    "nodeKey": "customer-portal-integration-accounts-v2--create-portal-session--create-session",
    "fixtureKey": "create-session-request"
  }
}
```

Make sure to verify events came from Stripe; our SDKs can do it easily with a webhook signing key.

#### 3.5 Handle Accounts v2 customer-configuration updates

Node key: `customer-portal-integration-accounts-v2--handle-webhooks--customer-account-updated-webhook`

Handle updates to the customer account configuration, including changes to configuration.customer.billing.default_payment_method.

- Event: `v2.core.account[configuration.customer].updated`

Event matching requirements:

```
{
  "eventPayloadType": "thin",
  "onApiRequest": {
    "chapterKey": "customer-portal-integration-accounts-v2--create-portal-session",
    "nodeKey": "customer-portal-integration-accounts-v2--create-portal-session--create-session",
    "fixtureKey": "create-session-request"
  }
}
```

Make sure to verify events came from Stripe; our SDKs can do it easily with a webhook signing key.

