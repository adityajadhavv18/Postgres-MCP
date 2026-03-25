-- ==========================================
-- AI AGENT DEMO DATABASE SETUP SCRIPT
-- ==========================================

-- =====================
-- CUSTOMERS TABLE
-- =====================
CREATE TABLE customers (
    customer_id SERIAL PRIMARY KEY,
    full_name VARCHAR(100),
    phone VARCHAR(20),
    email VARCHAR(120),
    city VARCHAR(50),
    lead_source VARCHAR(50),
    customer_status VARCHAR(20),
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    last_interaction_at TIMESTAMP
);

INSERT INTO customers 
(full_name, phone, email, city, lead_source, customer_status, last_interaction_at)
VALUES
('Rahul Sharma', '9876543210', 'rahul@gmail.com', 'Pune', 'Facebook Ads', 'active', NOW() - INTERVAL '2 hours'),
('Priya Mehta', '9823456712', 'priya@gmail.com', 'Mumbai', 'Website', 'lead', NOW() - INTERVAL '1 day'),
('Amit Kulkarni', '9123456780', 'amit@gmail.com', 'Pune', 'WhatsApp Campaign', 'active', NOW() - INTERVAL '30 minutes'),
('Sneha Patil', '9988776655', 'sneha@gmail.com', 'Nagpur', 'Referral', 'lost', NOW() - INTERVAL '5 days'),
('Karan Verma', '9090909090', 'karan@gmail.com', 'Bangalore', 'Instagram Ads', 'lead', NOW() - INTERVAL '3 hours');

-- =====================
-- ORDERS TABLE
-- =====================
CREATE TABLE orders (
    order_id SERIAL PRIMARY KEY,
    customer_id INT REFERENCES customers(customer_id),
    product_service_name VARCHAR(100),
    order_value DECIMAL(10,2),
    order_status VARCHAR(30),
    booked_by VARCHAR(20),
    payment_status VARCHAR(20),
    booking_date TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);

INSERT INTO orders
(customer_id, product_service_name, order_value, order_status, booked_by, payment_status)
VALUES
(1, 'Car Service Premium', 4500, 'confirmed', 'AI', 'paid'),
(3, 'Bike Full Wash', 800, 'completed', 'AI', 'paid'),
(2, 'Car Dent Repair', 3000, 'pending', 'Human', 'unpaid'),
(5, 'Interior Cleaning', 1500, 'confirmed', 'AI', 'partial');

-- =====================
-- CONVERSATIONS TABLE
-- =====================
CREATE TABLE conversations (
    conversation_id SERIAL PRIMARY KEY,
    customer_id INT REFERENCES customers(customer_id),
    channel VARCHAR(30),
    user_message TEXT,
    ai_response TEXT,
    intent_detected VARCHAR(50),
    sentiment VARCHAR(20),
    action_taken VARCHAR(100),
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);

INSERT INTO conversations
(customer_id, channel, user_message, ai_response, intent_detected, sentiment, action_taken)
VALUES
(1, 'WhatsApp', 'I want car service tomorrow', 'Sure Rahul, booking slot at 11 AM', 'booking_request', 'positive', 'booking_created'),
(3, 'WhatsApp', 'Is there any discount?', 'Yes we have 10% offer today', 'pricing_query', 'neutral', 'promo_sent'),
(2, 'Instagram', 'I will confirm later', 'Okay Priya, I will remind you in evening', 'hesitation', 'neutral', 'followup_scheduled'),
(5, 'Website Chat', 'How much time will cleaning take?', 'Approx 2 hours', 'service_query', 'positive', 'info_shared');

-- =====================
-- AI TASKS TABLE
-- =====================
CREATE TABLE ai_tasks (
    task_id SERIAL PRIMARY KEY,
    task_type VARCHAR(50),
    related_customer_id INT REFERENCES customers(customer_id),
    task_status VARCHAR(20),
    execution_time TIMESTAMP,
    success_score FLOAT,
    human_override BOOLEAN DEFAULT FALSE
);

INSERT INTO ai_tasks
(task_type, related_customer_id, task_status, execution_time, success_score, human_override)
VALUES
('book_service_slot', 1, 'executed', NOW() - INTERVAL '2 hours', 0.95, FALSE),
('send_discount_offer', 3, 'executed', NOW() - INTERVAL '1 hour', 0.88, FALSE),
('followup_reminder', 2, 'queued', NOW() + INTERVAL '3 hours', 0.75, FALSE),
('escalate_to_human', 5, 'executed', NOW() - INTERVAL '30 minutes', 0.60, TRUE);

-- =====================
-- FOLLOWUPS TABLE
-- =====================
CREATE TABLE followups (
    followup_id SERIAL PRIMARY KEY,
    customer_id INT REFERENCES customers(customer_id),
    followup_reason VARCHAR(100),
    scheduled_time TIMESTAMP,
    followup_status VARCHAR(20),
    triggered_by VARCHAR(20)
);

INSERT INTO followups
(customer_id, followup_reason, scheduled_time, followup_status, triggered_by)
VALUES
(2, 'Pending service confirmation', NOW() + INTERVAL '5 hours', 'pending', 'AI'),
(5, 'Payment reminder', NOW() + INTERVAL '1 day', 'pending', 'AI'),
(4, 'Re-engagement campaign', NOW() + INTERVAL '2 days', 'scheduled', 'AI');

-- =====================
-- AI INSIGHTS TABLE
-- =====================
CREATE TABLE ai_insights (
    insight_id SERIAL PRIMARY KEY,
    insight_type VARCHAR(50),
    insight_text TEXT,
    confidence_score FLOAT,
    generated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);

INSERT INTO ai_insights
(insight_type, insight_text, confidence_score)
VALUES
('revenue_opportunity', 'High conversion probability customers detected in Pune region', 0.91),
('engagement_drop', 'Customer responses reduce significantly after 8 PM', 0.84),
('upsell_signal', 'Bike wash customers likely to upgrade to detailing service', 0.78),
('campaign_effectiveness', 'Instagram campaigns generating higher quality leads', 0.88);