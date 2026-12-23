
export type Json = string | number | boolean | null | { [key: string]: Json | undefined } | Json[]

export type Database = {
  
  "graphql_public": {
          Tables: {
            [_ in never]: never
          }
          Views: {
            [_ in never]: never
          }
          Functions: {
            "graphql":
{ Args: { "extensions"?: Json,"operationName"?: string,"query"?: string,"variables"?: Json }; Returns: Json
                           }
          }
          Enums: {
            [_ in never]: never
          }
          CompositeTypes: {
            [_ in never]: never
          }
        },"public": {
          Tables: {
            "agent_reply_days": {
                  Row: {
                    "day": string,"replies": number,"user_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "day"?: string,"replies"?: number,"user_id": string
                  }
                  Update: {
                    "day"?: string,"replies"?: number,"user_id"?: string
                  }
                  Relationships: [
                    
                  ]
                },"agent_runs": {
                  Row: {
                    "cached_input_tokens": number,"channel": Database["public"]['Enums']["channel_kind"],"cost_microusd": number,"created_at": string,"group_id": string | null,"guest": boolean,"guest_session_id": string | null,"id": string,"input_tokens": number,"kind": string,"model": string,"organizer_id": string | null,"output_tokens": number,"trip_id": string | null,"user_id": string | null
                  }
                  ComputedFields: never
                  Insert: {
                    "cached_input_tokens"?: number,"channel": Database["public"]['Enums']["channel_kind"],"cost_microusd"?: number,"created_at"?: string,"group_id"?: string | null,"guest"?: boolean,"guest_session_id"?: string | null,"id"?: string,"input_tokens"?: number,"kind"?: string,"model": string,"organizer_id"?: string | null,"output_tokens"?: number,"trip_id"?: string | null,"user_id"?: string | null
                  }
                  Update: {
                    "cached_input_tokens"?: number,"channel"?: Database["public"]['Enums']["channel_kind"],"cost_microusd"?: number,"created_at"?: string,"group_id"?: string | null,"guest"?: boolean,"guest_session_id"?: string | null,"id"?: string,"input_tokens"?: number,"kind"?: string,"model"?: string,"organizer_id"?: string | null,"output_tokens"?: number,"trip_id"?: string | null,"user_id"?: string | null
                  }
                  Relationships: [
                    {
      foreignKeyName: "agent_runs_group_id_fkey"
      columns: ["group_id"]
isOneToOne: false
      referencedRelation: "groups"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "agent_runs_guest_session_id_fkey"
      columns: ["guest_session_id"]
isOneToOne: false
      referencedRelation: "guest_sessions"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "agent_runs_trip_id_fkey"
      columns: ["trip_id"]
isOneToOne: false
      referencedRelation: "trips"
      referencedColumns: ["id"]
    }
                  ]
                },"agent_threads": {
                  Row: {
                    "channel": Database["public"]['Enums']["channel_kind"],"group_id": string | null,"last_agent_message": string | null,"updated_at": string,"user_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "channel": Database["public"]['Enums']["channel_kind"],"group_id"?: string | null,"last_agent_message"?: string | null,"updated_at"?: string,"user_id": string
                  }
                  Update: {
                    "channel"?: Database["public"]['Enums']["channel_kind"],"group_id"?: string | null,"last_agent_message"?: string | null,"updated_at"?: string,"user_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "agent_threads_group_id_fkey"
      columns: ["group_id"]
isOneToOne: false
      referencedRelation: "groups"
      referencedColumns: ["id"]
    }
                  ]
                },"availability_days": {
                  Row: {
                    "day": string,"label": string | null,"source": string,"status": string,"trip_id": string,"user_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "day": string,"label"?: string | null,"source": string,"status": string,"trip_id": string,"user_id": string
                  }
                  Update: {
                    "day"?: string,"label"?: string | null,"source"?: string,"status"?: string,"trip_id"?: string,"user_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "availability_days_trip_id_fkey"
      columns: ["trip_id"]
isOneToOne: false
      referencedRelation: "trips"
      referencedColumns: ["id"]
    }
                  ]
                },"calendar_connections": {
                  Row: {
                    "created_at": string,"last_error": string | null,"last_synced_at": string | null,"provider": string,"secret_enc": string,"user_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "created_at"?: string,"last_error"?: string | null,"last_synced_at"?: string | null,"provider": string,"secret_enc": string,"user_id": string
                  }
                  Update: {
                    "created_at"?: string,"last_error"?: string | null,"last_synced_at"?: string | null,"provider"?: string,"secret_enc"?: string,"user_id"?: string
                  }
                  Relationships: [
                    
                  ]
                },"calendar_prefs": {
                  Row: {
                    "privacy": string,"smart_read": boolean,"updated_at": string,"user_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "privacy"?: string,"smart_read"?: boolean,"updated_at"?: string,"user_id": string
                  }
                  Update: {
                    "privacy"?: string,"smart_read"?: boolean,"updated_at"?: string,"user_id"?: string
                  }
                  Relationships: [
                    
                  ]
                },"cards_held": {
                  Row: {
                    "created_at": string,"id": string,"product": string,"user_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "created_at"?: string,"id"?: string,"product": string,"user_id": string
                  }
                  Update: {
                    "created_at"?: string,"id"?: string,"product"?: string,"user_id"?: string
                  }
                  Relationships: [
                    
                  ]
                },"channel_identities": {
                  Row: {
                    "channel": Database["public"]['Enums']["channel_kind"],"created_at": string,"external_id": string,"external_name": string | null,"user_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "channel": Database["public"]['Enums']["channel_kind"],"created_at"?: string,"external_id": string,"external_name"?: string | null,"user_id": string
                  }
                  Update: {
                    "channel"?: Database["public"]['Enums']["channel_kind"],"created_at"?: string,"external_id"?: string,"external_name"?: string | null,"user_id"?: string
                  }
                  Relationships: [
                    
                  ]
                },"channel_messages_seen": {
                  Row: {
                    "channel": Database["public"]['Enums']["channel_kind"],"message_id": string,"seen_at": string
                  }
                  ComputedFields: never
                  Insert: {
                    "channel": Database["public"]['Enums']["channel_kind"],"message_id": string,"seen_at"?: string
                  }
                  Update: {
                    "channel"?: Database["public"]['Enums']["channel_kind"],"message_id"?: string,"seen_at"?: string
                  }
                  Relationships: [
                    
                  ]
                },"date_options": {
                  Row: {
                    "created_at": string,"end_date": string,"id": string,"position": number,"start_date": string,"trip_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "created_at"?: string,"end_date": string,"id"?: string,"position": number,"start_date": string,"trip_id": string
                  }
                  Update: {
                    "created_at"?: string,"end_date"?: string,"id"?: string,"position"?: number,"start_date"?: string,"trip_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "date_options_trip_id_fkey"
      columns: ["trip_id"]
isOneToOne: false
      referencedRelation: "trips"
      referencedColumns: ["id"]
    }
                  ]
                },"date_votes": {
                  Row: {
                    "option_id": string,"updated_at": string,"user_id": string,"vote": string
                  }
                  ComputedFields: never
                  Insert: {
                    "option_id": string,"updated_at"?: string,"user_id": string,"vote": string
                  }
                  Update: {
                    "option_id"?: string,"updated_at"?: string,"user_id"?: string,"vote"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "date_votes_option_id_fkey"
      columns: ["option_id"]
isOneToOne: false
      referencedRelation: "date_options"
      referencedColumns: ["id"]
    }
                  ]
                },"expense_shares": {
                  Row: {
                    "expense_id": string,"share_minor": number,"user_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "expense_id": string,"share_minor": number,"user_id": string
                  }
                  Update: {
                    "expense_id"?: string,"share_minor"?: number,"user_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "expense_shares_expense_id_fkey"
      columns: ["expense_id"]
isOneToOne: false
      referencedRelation: "expenses"
      referencedColumns: ["id"]
    }
                  ]
                },"expenses": {
                  Row: {
                    "amount_minor": number,"booking_id": string | null,"created_at": string,"created_by": string | null,"currency": string,"description": string,"id": string,"paid_by": string,"splitwise_expense_id": number | null,"trip_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "amount_minor": number,"booking_id"?: string | null,"created_at"?: string,"created_by"?: string | null,"currency": string,"description": string,"id"?: string,"paid_by": string,"splitwise_expense_id"?: number | null,"trip_id": string
                  }
                  Update: {
                    "amount_minor"?: number,"booking_id"?: string | null,"created_at"?: string,"created_by"?: string | null,"currency"?: string,"description"?: string,"id"?: string,"paid_by"?: string,"splitwise_expense_id"?: number | null,"trip_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "expenses_booking_id_fkey"
      columns: ["booking_id"]
isOneToOne: false
      referencedRelation: "trip_bookings"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "expenses_trip_id_fkey"
      columns: ["trip_id"]
isOneToOne: false
      referencedRelation: "trips"
      referencedColumns: ["id"]
    }
                  ]
                },"fake_door_clicks": {
                  Row: {
                    "clicks": number,"month": string
                  }
                  ComputedFields: never
                  Insert: {
                    "clicks"?: number,"month": string
                  }
                  Update: {
                    "clicks"?: number,"month"?: string
                  }
                  Relationships: [
                    
                  ]
                },"flight_options": {
                  Row: {
                    "added_by": string,"airline": string,"arrive_local": string,"booking_url": string | null,"created_at": string,"currency": string,"depart_local": string,"destination": string,"flight_numbers": string | null,"id": string,"origin": string,"price_minor": number,"source": string,"stops": number,"trip_id": string,"user_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "added_by"?: string,"airline": string,"arrive_local": string,"booking_url"?: string | null,"created_at"?: string,"currency": string,"depart_local": string,"destination": string,"flight_numbers"?: string | null,"id"?: string,"origin": string,"price_minor": number,"source"?: string,"stops"?: number,"trip_id": string,"user_id": string
                  }
                  Update: {
                    "added_by"?: string,"airline"?: string,"arrive_local"?: string,"booking_url"?: string | null,"created_at"?: string,"currency"?: string,"depart_local"?: string,"destination"?: string,"flight_numbers"?: string | null,"id"?: string,"origin"?: string,"price_minor"?: number,"source"?: string,"stops"?: number,"trip_id"?: string,"user_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "flight_options_trip_id_fkey"
      columns: ["trip_id"]
isOneToOne: false
      referencedRelation: "trips"
      referencedColumns: ["id"]
    }
                  ]
                },"flight_picks": {
                  Row: {
                    "created_at": string,"option_id": string,"trip_id": string,"user_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "created_at"?: string,"option_id": string,"trip_id": string,"user_id": string
                  }
                  Update: {
                    "created_at"?: string,"option_id"?: string,"trip_id"?: string,"user_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "flight_picks_option_id_fkey"
      columns: ["option_id"]
isOneToOne: false
      referencedRelation: "flight_options"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "flight_picks_trip_id_fkey"
      columns: ["trip_id"]
isOneToOne: false
      referencedRelation: "trips"
      referencedColumns: ["id"]
    }
                  ]
                },"group_channels": {
                  Row: {
                    "bound_by": string | null,"channel": Database["public"]['Enums']["channel_kind"],"created_at": string,"external_chat_id": string,"group_id": string,"join_code": string
                  }
                  ComputedFields: never
                  Insert: {
                    "bound_by"?: string | null,"channel": Database["public"]['Enums']["channel_kind"],"created_at"?: string,"external_chat_id": string,"group_id": string,"join_code"?: string
                  }
                  Update: {
                    "bound_by"?: string | null,"channel"?: Database["public"]['Enums']["channel_kind"],"created_at"?: string,"external_chat_id"?: string,"group_id"?: string,"join_code"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "group_channels_group_id_fkey"
      columns: ["group_id"]
isOneToOne: false
      referencedRelation: "groups"
      referencedColumns: ["id"]
    }
                  ]
                },"group_invites": {
                  Row: {
                    "group_id": string,"token": string,"updated_at": string
                  }
                  ComputedFields: never
                  Insert: {
                    "group_id": string,"token"?: string,"updated_at"?: string
                  }
                  Update: {
                    "group_id"?: string,"token"?: string,"updated_at"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "group_invites_group_id_fkey"
      columns: ["group_id"]
isOneToOne: true
      referencedRelation: "groups"
      referencedColumns: ["id"]
    }
                  ]
                },"group_join_requests": {
                  Row: {
                    "created_at": string,"group_id": string,"user_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "created_at"?: string,"group_id": string,"user_id": string
                  }
                  Update: {
                    "created_at"?: string,"group_id"?: string,"user_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "group_join_requests_group_id_fkey"
      columns: ["group_id"]
isOneToOne: false
      referencedRelation: "groups"
      referencedColumns: ["id"]
    }
                  ]
                },"group_members": {
                  Row: {
                    "group_id": string,"joined_at": string,"role": Database["public"]['Enums']["member_role"],"user_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "group_id": string,"joined_at"?: string,"role"?: Database["public"]['Enums']["member_role"],"user_id": string
                  }
                  Update: {
                    "group_id"?: string,"joined_at"?: string,"role"?: Database["public"]['Enums']["member_role"],"user_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "group_members_group_id_fkey"
      columns: ["group_id"]
isOneToOne: false
      referencedRelation: "groups"
      referencedColumns: ["id"]
    }
                  ]
                },"group_removals": {
                  Row: {
                    "group_id": string,"removed_at": string,"removed_by": string | null,"user_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "group_id": string,"removed_at"?: string,"removed_by"?: string | null,"user_id": string
                  }
                  Update: {
                    "group_id"?: string,"removed_at"?: string,"removed_by"?: string | null,"user_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "group_removals_group_id_fkey"
      columns: ["group_id"]
isOneToOne: false
      referencedRelation: "groups"
      referencedColumns: ["id"]
    }
                  ]
                },"groups": {
                  Row: {
                    "created_at": string,"created_by": string | null,"id": string,"name": string
                  }
                  ComputedFields: never
                  Insert: {
                    "created_at"?: string,"created_by"?: string | null,"id"?: string,"name": string
                  }
                  Update: {
                    "created_at"?: string,"created_by"?: string | null,"id"?: string,"name"?: string
                  }
                  Relationships: [
                    
                  ]
                },"guest_sessions": {
                  Row: {
                    "created_at": string,"draft": NonNullable<Json>,"id": string,"ip_hash": string,"last_agent_message": string | null,"replies": number,"token_hash": string,"updated_at": string
                  }
                  ComputedFields: never
                  Insert: {
                    "created_at"?: string,"draft"?: NonNullable<Json>,"id"?: string,"ip_hash": string,"last_agent_message"?: string | null,"replies"?: number,"token_hash": string,"updated_at"?: string
                  }
                  Update: {
                    "created_at"?: string,"draft"?: NonNullable<Json>,"id"?: string,"ip_hash"?: string,"last_agent_message"?: string | null,"replies"?: number,"token_hash"?: string,"updated_at"?: string
                  }
                  Relationships: [
                    
                  ]
                },"invitees": {
                  Row: {
                    "added_by": string | null,"confirmed_at": string | null,"created_at": string,"group_id": string,"id": string,"joined_user_id": string | null,"name": string,"phone": string
                  }
                  ComputedFields: never
                  Insert: {
                    "added_by"?: string | null,"confirmed_at"?: string | null,"created_at"?: string,"group_id": string,"id"?: string,"joined_user_id"?: string | null,"name": string,"phone": string
                  }
                  Update: {
                    "added_by"?: string | null,"confirmed_at"?: string | null,"created_at"?: string,"group_id"?: string,"id"?: string,"joined_user_id"?: string | null,"name"?: string,"phone"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "invitees_group_id_fkey"
      columns: ["group_id"]
isOneToOne: false
      referencedRelation: "groups"
      referencedColumns: ["id"]
    }
                  ]
                },"itinerary_items": {
                  Row: {
                    "created_at": string,"created_by": string | null,"day": string,"details": string | null,"id": string,"place": string | null,"source": string,"start_time": string | null,"status": string,"title": string,"trip_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "created_at"?: string,"created_by"?: string | null,"day": string,"details"?: string | null,"id"?: string,"place"?: string | null,"source"?: string,"start_time"?: string | null,"status"?: string,"title": string,"trip_id": string
                  }
                  Update: {
                    "created_at"?: string,"created_by"?: string | null,"day"?: string,"details"?: string | null,"id"?: string,"place"?: string | null,"source"?: string,"start_time"?: string | null,"status"?: string,"title"?: string,"trip_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "itinerary_items_trip_id_fkey"
      columns: ["trip_id"]
isOneToOne: false
      referencedRelation: "trips"
      referencedColumns: ["id"]
    }
                  ]
                },"itinerary_votes": {
                  Row: {
                    "item_id": string,"user_id": string,"vote": number
                  }
                  ComputedFields: never
                  Insert: {
                    "item_id": string,"user_id"?: string,"vote": number
                  }
                  Update: {
                    "item_id"?: string,"user_id"?: string,"vote"?: number
                  }
                  Relationships: [
                    {
      foreignKeyName: "itinerary_votes_item_id_fkey"
      columns: ["item_id"]
isOneToOne: false
      referencedRelation: "itinerary_items"
      referencedColumns: ["id"]
    }
                  ]
                },"learning_signals": {
                  Row: {
                    "count": number,"month": string,"signal": string,"trip_type": string
                  }
                  ComputedFields: never
                  Insert: {
                    "count"?: number,"month": string,"signal": string,"trip_type": string
                  }
                  Update: {
                    "count"?: number,"month"?: string,"signal"?: string,"trip_type"?: string
                  }
                  Relationships: [
                    
                  ]
                },"link_tokens": {
                  Row: {
                    "created_at": string,"destination": string,"expires_at": string,"id": string,"token_hash": string,"used_at": string | null,"user_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "created_at"?: string,"destination": string,"expires_at": string,"id"?: string,"token_hash": string,"used_at"?: string | null,"user_id": string
                  }
                  Update: {
                    "created_at"?: string,"destination"?: string,"expires_at"?: string,"id"?: string,"token_hash"?: string,"used_at"?: string | null,"user_id"?: string
                  }
                  Relationships: [
                    
                  ]
                },"loyalty_accounts": {
                  Row: {
                    "as_of": string | null,"balance": number,"created_at": string,"id": string,"program": string,"user_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "as_of"?: string | null,"balance": number,"created_at"?: string,"id"?: string,"program": string,"user_id": string
                  }
                  Update: {
                    "as_of"?: string | null,"balance"?: number,"created_at"?: string,"id"?: string,"program"?: string,"user_id"?: string
                  }
                  Relationships: [
                    
                  ]
                },"messaging_opt_outs": {
                  Row: {
                    "created_at": string,"phone": string
                  }
                  ComputedFields: never
                  Insert: {
                    "created_at"?: string,"phone": string
                  }
                  Update: {
                    "created_at"?: string,"phone"?: string
                  }
                  Relationships: [
                    
                  ]
                },"pay_handles": {
                  Row: {
                    "cashapp": string | null,"paypal": string | null,"updated_at": string,"user_id": string,"venmo": string | null
                  }
                  ComputedFields: never
                  Insert: {
                    "cashapp"?: string | null,"paypal"?: string | null,"updated_at"?: string,"user_id": string,"venmo"?: string | null
                  }
                  Update: {
                    "cashapp"?: string | null,"paypal"?: string | null,"updated_at"?: string,"user_id"?: string,"venmo"?: string | null
                  }
                  Relationships: [
                    
                  ]
                },"pay_link_opens": {
                  Row: {
                    "amount_minor": number,"currency": string,"from_user": string,"method": string,"opened_at": string,"to_user": string,"trip_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "amount_minor": number,"currency": string,"from_user": string,"method": string,"opened_at"?: string,"to_user": string,"trip_id": string
                  }
                  Update: {
                    "amount_minor"?: number,"currency"?: string,"from_user"?: string,"method"?: string,"opened_at"?: string,"to_user"?: string,"trip_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "pay_link_opens_trip_id_fkey"
      columns: ["trip_id"]
isOneToOne: false
      referencedRelation: "trips"
      referencedColumns: ["id"]
    }
                  ]
                },"payments": {
                  Row: {
                    "amount_minor": number,"created_at": string,"currency": string,"from_user": string,"id": string,"marked_by": string | null,"method": string,"splitwise_expense_id": number | null,"to_user": string,"trip_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "amount_minor": number,"created_at"?: string,"currency": string,"from_user": string,"id"?: string,"marked_by"?: string | null,"method"?: string,"splitwise_expense_id"?: number | null,"to_user": string,"trip_id": string
                  }
                  Update: {
                    "amount_minor"?: number,"created_at"?: string,"currency"?: string,"from_user"?: string,"id"?: string,"marked_by"?: string | null,"method"?: string,"splitwise_expense_id"?: number | null,"to_user"?: string,"trip_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "payments_trip_id_fkey"
      columns: ["trip_id"]
isOneToOne: false
      referencedRelation: "trips"
      referencedColumns: ["id"]
    }
                  ]
                },"pending_imports": {
                  Row: {
                    "created_at": string,"created_by": string | null,"expires_at": string,"fields": NonNullable<Json>,"group_id": string,"id": string,"trip_id": string | null
                  }
                  ComputedFields: never
                  Insert: {
                    "created_at"?: string,"created_by"?: string | null,"expires_at"?: string,"fields": NonNullable<Json>,"group_id": string,"id"?: string,"trip_id"?: string | null
                  }
                  Update: {
                    "created_at"?: string,"created_by"?: string | null,"expires_at"?: string,"fields"?: NonNullable<Json>,"group_id"?: string,"id"?: string,"trip_id"?: string | null
                  }
                  Relationships: [
                    {
      foreignKeyName: "pending_imports_group_id_fkey"
      columns: ["group_id"]
isOneToOne: false
      referencedRelation: "groups"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "pending_imports_trip_id_fkey"
      columns: ["trip_id"]
isOneToOne: false
      referencedRelation: "trips"
      referencedColumns: ["id"]
    }
                  ]
                },"phone_link_codes": {
                  Row: {
                    "code_hash": string,"created_at": string,"expires_at": string,"group_id": string | null,"used_at": string | null,"user_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "code_hash": string,"created_at"?: string,"expires_at": string,"group_id"?: string | null,"used_at"?: string | null,"user_id": string
                  }
                  Update: {
                    "code_hash"?: string,"created_at"?: string,"expires_at"?: string,"group_id"?: string | null,"used_at"?: string | null,"user_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "phone_link_codes_group_id_fkey"
      columns: ["group_id"]
isOneToOne: false
      referencedRelation: "groups"
      referencedColumns: ["id"]
    }
                  ]
                },"preference_uses": {
                  Row: {
                    "mentioned_at": string | null,"pref": string,"trip_id": string,"used_at": string,"user_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "mentioned_at"?: string | null,"pref": string,"trip_id": string,"used_at"?: string,"user_id"?: string
                  }
                  Update: {
                    "mentioned_at"?: string | null,"pref"?: string,"trip_id"?: string,"used_at"?: string,"user_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "preference_uses_trip_id_fkey"
      columns: ["trip_id"]
isOneToOne: false
      referencedRelation: "trips"
      referencedColumns: ["id"]
    }
                  ]
                },"private_shares": {
                  Row: {
                    "created_at": string,"group_id": string,"user_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "created_at"?: string,"group_id": string,"user_id": string
                  }
                  Update: {
                    "created_at"?: string,"group_id"?: string,"user_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "private_shares_group_id_fkey"
      columns: ["group_id"]
isOneToOne: false
      referencedRelation: "groups"
      referencedColumns: ["id"]
    }
                  ]
                },"profile_details": {
                  Row: {
                    "accessibility_note": string | null,"budget_comfort": Database["public"]['Enums']["budget_band"] | null,"citizenship_country": string | null,"phone": string | null,"updated_at": string,"user_id": string,"visa_note": string | null
                  }
                  ComputedFields: never
                  Insert: {
                    "accessibility_note"?: string | null,"budget_comfort"?: Database["public"]['Enums']["budget_band"] | null,"citizenship_country"?: string | null,"phone"?: string | null,"updated_at"?: string,"user_id": string,"visa_note"?: string | null
                  }
                  Update: {
                    "accessibility_note"?: string | null,"budget_comfort"?: Database["public"]['Enums']["budget_band"] | null,"citizenship_country"?: string | null,"phone"?: string | null,"updated_at"?: string,"user_id"?: string,"visa_note"?: string | null
                  }
                  Relationships: [
                    
                  ]
                },"profile_drafts": {
                  Row: {
                    "expires_at": string,"fields": NonNullable<Json>,"group_id": string,"updated_at": string,"user_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "expires_at"?: string,"fields"?: NonNullable<Json>,"group_id": string,"updated_at"?: string,"user_id": string
                  }
                  Update: {
                    "expires_at"?: string,"fields"?: NonNullable<Json>,"group_id"?: string,"updated_at"?: string,"user_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "profile_drafts_group_id_fkey"
      columns: ["group_id"]
isOneToOne: false
      referencedRelation: "groups"
      referencedColumns: ["id"]
    }
                  ]
                },"profile_private": {
                  Row: {
                    "birth_year": number | null,"updated_at": string,"user_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "birth_year"?: number | null,"updated_at"?: string,"user_id": string
                  }
                  Update: {
                    "birth_year"?: number | null,"updated_at"?: string,"user_id"?: string
                  }
                  Relationships: [
                    
                  ]
                },"profiles": {
                  Row: {
                    "activities": (string)[],"birth_day": number | null,"birth_month": number | null,"completed_at": string | null,"created_at": string,"dietary": (string)[],"dietary_note": string | null,"dietary_set": boolean,"display_name": string,"home_airports": (string)[],"learning_opt_out": boolean,"pace": Database["public"]['Enums']["pace_pref"] | null,"rooming": string | null,"ski": Database["public"]['Enums']["ski_pref"] | null,"time_zone": string | null,"updated_at": string,"user_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "activities"?: (string)[],"birth_day"?: number | null,"birth_month"?: number | null,"completed_at"?: string | null,"created_at"?: string,"dietary"?: (string)[],"dietary_note"?: string | null,"dietary_set"?: boolean,"display_name"?: string,"home_airports"?: (string)[],"learning_opt_out"?: boolean,"pace"?: Database["public"]['Enums']["pace_pref"] | null,"rooming"?: string | null,"ski"?: Database["public"]['Enums']["ski_pref"] | null,"time_zone"?: string | null,"updated_at"?: string,"user_id": string
                  }
                  Update: {
                    "activities"?: (string)[],"birth_day"?: number | null,"birth_month"?: number | null,"completed_at"?: string | null,"created_at"?: string,"dietary"?: (string)[],"dietary_note"?: string | null,"dietary_set"?: boolean,"display_name"?: string,"home_airports"?: (string)[],"learning_opt_out"?: boolean,"pace"?: Database["public"]['Enums']["pace_pref"] | null,"rooming"?: string | null,"ski"?: Database["public"]['Enums']["ski_pref"] | null,"time_zone"?: string | null,"updated_at"?: string,"user_id"?: string
                  }
                  Relationships: [
                    
                  ]
                },"provider_usage": {
                  Row: {
                    "count": number,"day": string,"provider": string
                  }
                  ComputedFields: never
                  Insert: {
                    "count"?: number,"day": string,"provider": string
                  }
                  Update: {
                    "count"?: number,"day"?: string,"provider"?: string
                  }
                  Relationships: [
                    
                  ]
                },"reminders_sent": {
                  Row: {
                    "channel": string,"kind": string,"sent_at": string,"stage": string,"trip_id": string,"user_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "channel": string,"kind": string,"sent_at"?: string,"stage": string,"trip_id": string,"user_id": string
                  }
                  Update: {
                    "channel"?: string,"kind"?: string,"sent_at"?: string,"stage"?: string,"trip_id"?: string,"user_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "reminders_sent_trip_id_fkey"
      columns: ["trip_id"]
isOneToOne: false
      referencedRelation: "trips"
      referencedColumns: ["id"]
    }
                  ]
                },"spend_alerts": {
                  Row: {
                    "cap": string,"created_at": string,"day": string,"group_id": string | null,"user_id": string | null
                  }
                  ComputedFields: never
                  Insert: {
                    "cap": string,"created_at"?: string,"day"?: string,"group_id"?: string | null,"user_id"?: string | null
                  }
                  Update: {
                    "cap"?: string,"created_at"?: string,"day"?: string,"group_id"?: string | null,"user_id"?: string | null
                  }
                  Relationships: [
                    {
      foreignKeyName: "spend_alerts_group_id_fkey"
      columns: ["group_id"]
isOneToOne: false
      referencedRelation: "groups"
      referencedColumns: ["id"]
    }
                  ]
                },"splitwise_connections": {
                  Row: {
                    "connected_at": string,"splitwise_user_id": number,"token_sealed": string,"user_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "connected_at"?: string,"splitwise_user_id": number,"token_sealed": string,"user_id": string
                  }
                  Update: {
                    "connected_at"?: string,"splitwise_user_id"?: number,"token_sealed"?: string,"user_id"?: string
                  }
                  Relationships: [
                    
                  ]
                },"splitwise_groups": {
                  Row: {
                    "created_at": string,"created_by": string | null,"splitwise_group_id": number,"trip_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "created_at"?: string,"created_by"?: string | null,"splitwise_group_id": number,"trip_id": string
                  }
                  Update: {
                    "created_at"?: string,"created_by"?: string | null,"splitwise_group_id"?: number,"trip_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "splitwise_groups_trip_id_fkey"
      columns: ["trip_id"]
isOneToOne: true
      referencedRelation: "trips"
      referencedColumns: ["id"]
    }
                  ]
                },"trip_answers": {
                  Row: {
                    "answers": NonNullable<Json>,"trip_id": string,"updated_at": string,"user_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "answers"?: NonNullable<Json>,"trip_id": string,"updated_at"?: string,"user_id": string
                  }
                  Update: {
                    "answers"?: NonNullable<Json>,"trip_id"?: string,"updated_at"?: string,"user_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "trip_answers_trip_id_fkey"
      columns: ["trip_id"]
isOneToOne: false
      referencedRelation: "trips"
      referencedColumns: ["id"]
    }
                  ]
                },"trip_booking_codes": {
                  Row: {
                    "booking_id": string,"confirmation_code": string
                  }
                  ComputedFields: never
                  Insert: {
                    "booking_id": string,"confirmation_code": string
                  }
                  Update: {
                    "booking_id"?: string,"confirmation_code"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "trip_booking_codes_booking_id_fkey"
      columns: ["booking_id"]
isOneToOne: true
      referencedRelation: "trip_bookings"
      referencedColumns: ["id"]
    }
                  ]
                },"trip_bookings": {
                  Row: {
                    "address": string | null,"bedrooms": number | null,"beds": number | null,"check_in_time": string | null,"check_out_time": string | null,"created_at": string,"created_by": string | null,"currency": string | null,"end_date": string | null,"end_time": string | null,"id": string,"kind": Database["public"]['Enums']["booking_kind"],"max_guests": number | null,"name": string | null,"notes": string | null,"party_size": number | null,"source": string | null,"start_date": string | null,"start_time": string | null,"total_cost_minor": number | null,"trip_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "address"?: string | null,"bedrooms"?: number | null,"beds"?: number | null,"check_in_time"?: string | null,"check_out_time"?: string | null,"created_at"?: string,"created_by"?: string | null,"currency"?: string | null,"end_date"?: string | null,"end_time"?: string | null,"id"?: string,"kind": Database["public"]['Enums']["booking_kind"],"max_guests"?: number | null,"name"?: string | null,"notes"?: string | null,"party_size"?: number | null,"source"?: string | null,"start_date"?: string | null,"start_time"?: string | null,"total_cost_minor"?: number | null,"trip_id": string
                  }
                  Update: {
                    "address"?: string | null,"bedrooms"?: number | null,"beds"?: number | null,"check_in_time"?: string | null,"check_out_time"?: string | null,"created_at"?: string,"created_by"?: string | null,"currency"?: string | null,"end_date"?: string | null,"end_time"?: string | null,"id"?: string,"kind"?: Database["public"]['Enums']["booking_kind"],"max_guests"?: number | null,"name"?: string | null,"notes"?: string | null,"party_size"?: number | null,"source"?: string | null,"start_date"?: string | null,"start_time"?: string | null,"total_cost_minor"?: number | null,"trip_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "trip_bookings_trip_id_fkey"
      columns: ["trip_id"]
isOneToOne: false
      referencedRelation: "trips"
      referencedColumns: ["id"]
    }
                  ]
                },"trip_cache": {
                  Row: {
                    "fetched_at": string,"key": string,"kind": string,"payload": NonNullable<Json>,"trip_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "fetched_at"?: string,"key": string,"kind": string,"payload": NonNullable<Json>,"trip_id": string
                  }
                  Update: {
                    "fetched_at"?: string,"key"?: string,"kind"?: string,"payload"?: NonNullable<Json>,"trip_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "trip_cache_trip_id_fkey"
      columns: ["trip_id"]
isOneToOne: false
      referencedRelation: "trips"
      referencedColumns: ["id"]
    }
                  ]
                },"trip_covers": {
                  Row: {
                    "covered_id": string,"created_at": string,"payer_id": string,"trip_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "covered_id": string,"created_at"?: string,"payer_id": string,"trip_id": string
                  }
                  Update: {
                    "covered_id"?: string,"created_at"?: string,"payer_id"?: string,"trip_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "trip_covers_trip_id_fkey"
      columns: ["trip_id"]
isOneToOne: false
      referencedRelation: "trips"
      referencedColumns: ["id"]
    }
                  ]
                },"trip_deadlines": {
                  Row: {
                    "due_date": string,"kind": string,"trip_id": string,"updated_at": string
                  }
                  ComputedFields: never
                  Insert: {
                    "due_date": string,"kind": string,"trip_id": string,"updated_at"?: string
                  }
                  Update: {
                    "due_date"?: string,"kind"?: string,"trip_id"?: string,"updated_at"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "trip_deadlines_trip_id_fkey"
      columns: ["trip_id"]
isOneToOne: false
      referencedRelation: "trips"
      referencedColumns: ["id"]
    }
                  ]
                },"trip_flags": {
                  Row: {
                    "internal": boolean,"set_at": string,"trip_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "internal": boolean,"set_at"?: string,"trip_id": string
                  }
                  Update: {
                    "internal"?: boolean,"set_at"?: string,"trip_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "trip_flags_trip_id_fkey"
      columns: ["trip_id"]
isOneToOne: true
      referencedRelation: "trips"
      referencedColumns: ["id"]
    }
                  ]
                },"trip_listing_votes": {
                  Row: {
                    "listing_id": string,"trip_id": string,"updated_at": string,"user_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "listing_id": string,"trip_id": string,"updated_at"?: string,"user_id": string
                  }
                  Update: {
                    "listing_id"?: string,"trip_id"?: string,"updated_at"?: string,"user_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "trip_listing_votes_listing_id_fkey"
      columns: ["listing_id"]
isOneToOne: false
      referencedRelation: "trip_listings"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "trip_listing_votes_trip_id_fkey"
      columns: ["trip_id"]
isOneToOne: false
      referencedRelation: "trips"
      referencedColumns: ["id"]
    }
                  ]
                },"trip_listings": {
                  Row: {
                    "added_by": string,"created_at": string,"id": string,"listing_ref": string,"site": string,"trip_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "added_by"?: string,"created_at"?: string,"id"?: string,"listing_ref": string,"site": string,"trip_id": string
                  }
                  Update: {
                    "added_by"?: string,"created_at"?: string,"id"?: string,"listing_ref"?: string,"site"?: string,"trip_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "trip_listings_trip_id_fkey"
      columns: ["trip_id"]
isOneToOne: false
      referencedRelation: "trips"
      referencedColumns: ["id"]
    }
                  ]
                },"trip_members": {
                  Row: {
                    "availability_set_at": string | null,"covered_by": string | null,"flight_booked_at": string | null,"free_days_only": boolean,"paying_for": Database["public"]['Enums']["paying_for"] | null,"paying_for_names": (string)[],"rsvp": Database["public"]['Enums']["rsvp_status"] | null,"setup_done_at": string | null,"trip_id": string,"updated_at": string,"user_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "availability_set_at"?: string | null,"covered_by"?: string | null,"flight_booked_at"?: string | null,"free_days_only"?: boolean,"paying_for"?: Database["public"]['Enums']["paying_for"] | null,"paying_for_names"?: (string)[],"rsvp"?: Database["public"]['Enums']["rsvp_status"] | null,"setup_done_at"?: string | null,"trip_id": string,"updated_at"?: string,"user_id": string
                  }
                  Update: {
                    "availability_set_at"?: string | null,"covered_by"?: string | null,"flight_booked_at"?: string | null,"free_days_only"?: boolean,"paying_for"?: Database["public"]['Enums']["paying_for"] | null,"paying_for_names"?: (string)[],"rsvp"?: Database["public"]['Enums']["rsvp_status"] | null,"setup_done_at"?: string | null,"trip_id"?: string,"updated_at"?: string,"user_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "trip_members_trip_id_fkey"
      columns: ["trip_id"]
isOneToOne: false
      referencedRelation: "trips"
      referencedColumns: ["id"]
    }
                  ]
                },"trip_milestones": {
                  Row: {
                    "at": string,"step": string,"trip_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "at"?: string,"step": string,"trip_id": string
                  }
                  Update: {
                    "at"?: string,"step"?: string,"trip_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "trip_milestones_trip_id_fkey"
      columns: ["trip_id"]
isOneToOne: false
      referencedRelation: "trips"
      referencedColumns: ["id"]
    }
                  ]
                },"trip_outcome_links": {
                  Row: {
                    "outcome_id": string,"trip_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "outcome_id": string,"trip_id": string
                  }
                  Update: {
                    "outcome_id"?: string,"trip_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "trip_outcome_links_outcome_id_fkey"
      columns: ["outcome_id"]
isOneToOne: false
      referencedRelation: "trip_outcomes"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "trip_outcome_links_trip_id_fkey"
      columns: ["trip_id"]
isOneToOne: true
      referencedRelation: "trips"
      referencedColumns: ["id"]
    }
                  ]
                },"trip_outcomes": {
                  Row: {
                    "cost_band": string | null,"destination": string,"group_size_band": string,"id": string,"lodging_type": string | null,"month": string,"origin_regions": (string)[],"season": string,"trip_type": string,"went_again_no": number,"went_again_yes": number
                  }
                  ComputedFields: never
                  Insert: {
                    "cost_band"?: string | null,"destination": string,"group_size_band": string,"id"?: string,"lodging_type"?: string | null,"month"?: string,"origin_regions"?: (string)[],"season": string,"trip_type": string,"went_again_no"?: number,"went_again_yes"?: number
                  }
                  Update: {
                    "cost_band"?: string | null,"destination"?: string,"group_size_band"?: string,"id"?: string,"lodging_type"?: string | null,"month"?: string,"origin_regions"?: (string)[],"season"?: string,"trip_type"?: string,"went_again_no"?: number,"went_again_yes"?: number
                  }
                  Relationships: [
                    
                  ]
                },"trip_questions": {
                  Row: {
                    "allow_other": boolean,"created_at": string,"id": string,"key": string,"kind": string,"options": (string)[],"position": number,"prompt": string,"trip_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "allow_other"?: boolean,"created_at"?: string,"id"?: string,"key": string,"kind": string,"options": (string)[],"position": number,"prompt": string,"trip_id": string
                  }
                  Update: {
                    "allow_other"?: boolean,"created_at"?: string,"id"?: string,"key"?: string,"kind"?: string,"options"?: (string)[],"position"?: number,"prompt"?: string,"trip_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "trip_questions_trip_id_fkey"
      columns: ["trip_id"]
isOneToOne: false
      referencedRelation: "trips"
      referencedColumns: ["id"]
    }
                  ]
                },"trip_sponsorships": {
                  Row: {
                    "amount_minor": number,"created_at": string,"currency": string,"splitwise_expense_id": number | null,"sponsor_id": string,"trip_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "amount_minor": number,"created_at"?: string,"currency": string,"splitwise_expense_id"?: number | null,"sponsor_id": string,"trip_id": string
                  }
                  Update: {
                    "amount_minor"?: number,"created_at"?: string,"currency"?: string,"splitwise_expense_id"?: number | null,"sponsor_id"?: string,"trip_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "trip_sponsorships_trip_id_fkey"
      columns: ["trip_id"]
isOneToOne: false
      referencedRelation: "trips"
      referencedColumns: ["id"]
    }
                  ]
                },"trip_suggestions": {
                  Row: {
                    "created_at": string,"id": string,"kind": string,"reason": string,"status": string,"title": string,"trip_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "created_at"?: string,"id"?: string,"kind": string,"reason": string,"status"?: string,"title": string,"trip_id": string
                  }
                  Update: {
                    "created_at"?: string,"id"?: string,"kind"?: string,"reason"?: string,"status"?: string,"title"?: string,"trip_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "trip_suggestions_trip_id_fkey"
      columns: ["trip_id"]
isOneToOne: false
      referencedRelation: "trips"
      referencedColumns: ["id"]
    }
                  ]
                },"trips": {
                  Row: {
                    "budget_currency": string | null,"budget_per_person_minor": number | null,"created_at": string,"created_by": string | null,"dates_status": string,"destination": string | null,"destination_airport": string | null,"destination_label": string | null,"destination_lat": number | null,"destination_lon": number | null,"end_date": string | null,"entry_mode": Database["public"]['Enums']["trip_entry_mode"],"flight_currency": string,"flight_picks_shared_at": string | null,"flight_weight_cost": number,"flight_weight_fair": number,"flight_weight_together": number,"group_id": string,"has_lodging": boolean,"ics_token": string,"id": string,"international": boolean,"min_people": number | null,"name": string,"needs_flights": boolean,"plan": NonNullable<Json>,"questions_status": string,"rough_idea": string | null,"start_date": string | null,"status": Database["public"]['Enums']["trip_status"],"trip_nights": number | null,"updated_at": string,"window_end": string | null,"window_start": string | null
                  }
                  ComputedFields: never
                  Insert: {
                    "budget_currency"?: string | null,"budget_per_person_minor"?: number | null,"created_at"?: string,"created_by"?: string | null,"dates_status"?: string,"destination"?: string | null,"destination_airport"?: string | null,"destination_label"?: string | null,"destination_lat"?: number | null,"destination_lon"?: number | null,"end_date"?: string | null,"entry_mode": Database["public"]['Enums']["trip_entry_mode"],"flight_currency"?: string,"flight_picks_shared_at"?: string | null,"flight_weight_cost"?: number,"flight_weight_fair"?: number,"flight_weight_together"?: number,"group_id": string,"has_lodging"?: boolean,"ics_token"?: string,"id"?: string,"international"?: boolean,"min_people"?: number | null,"name": string,"needs_flights"?: boolean,"plan"?: NonNullable<Json>,"questions_status"?: string,"rough_idea"?: string | null,"start_date"?: string | null,"status"?: Database["public"]['Enums']["trip_status"],"trip_nights"?: number | null,"updated_at"?: string,"window_end"?: string | null,"window_start"?: string | null
                  }
                  Update: {
                    "budget_currency"?: string | null,"budget_per_person_minor"?: number | null,"created_at"?: string,"created_by"?: string | null,"dates_status"?: string,"destination"?: string | null,"destination_airport"?: string | null,"destination_label"?: string | null,"destination_lat"?: number | null,"destination_lon"?: number | null,"end_date"?: string | null,"entry_mode"?: Database["public"]['Enums']["trip_entry_mode"],"flight_currency"?: string,"flight_picks_shared_at"?: string | null,"flight_weight_cost"?: number,"flight_weight_fair"?: number,"flight_weight_together"?: number,"group_id"?: string,"has_lodging"?: boolean,"ics_token"?: string,"id"?: string,"international"?: boolean,"min_people"?: number | null,"name"?: string,"needs_flights"?: boolean,"plan"?: NonNullable<Json>,"questions_status"?: string,"rough_idea"?: string | null,"start_date"?: string | null,"status"?: Database["public"]['Enums']["trip_status"],"trip_nights"?: number | null,"updated_at"?: string,"window_end"?: string | null,"window_start"?: string | null
                  }
                  Relationships: [
                    {
      foreignKeyName: "trips_group_id_fkey"
      columns: ["group_id"]
isOneToOne: false
      referencedRelation: "groups"
      referencedColumns: ["id"]
    }
                  ]
                },"waitlist_attempts": {
                  Row: {
                    "attempted_at": string,"id": number,"ip_hash": string
                  }
                  ComputedFields: never
                  Insert: {
                    "attempted_at"?: string,"id"?: never,"ip_hash": string
                  }
                  Update: {
                    "attempted_at"?: string,"id"?: never,"ip_hash"?: string
                  }
                  Relationships: [
                    
                  ]
                },"waitlist_signups": {
                  Row: {
                    "consent_text": string,"consent_version": string,"consented_at": string,"created_at": string,"id": string,"launch_replied_at": string | null,"launch_texted_at": string | null,"phone_e164": string,"source": string
                  }
                  ComputedFields: never
                  Insert: {
                    "consent_text": string,"consent_version": string,"consented_at"?: string,"created_at"?: string,"id"?: string,"launch_replied_at"?: string | null,"launch_texted_at"?: string | null,"phone_e164": string,"source"?: string
                  }
                  Update: {
                    "consent_text"?: string,"consent_version"?: string,"consented_at"?: string,"created_at"?: string,"id"?: string,"launch_replied_at"?: string | null,"launch_texted_at"?: string | null,"phone_e164"?: string,"source"?: string
                  }
                  Relationships: [
                    
                  ]
                },"went_again_answers": {
                  Row: {
                    "answered_at": string,"trip_id": string,"user_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "answered_at"?: string,"trip_id": string,"user_id": string
                  }
                  Update: {
                    "answered_at"?: string,"trip_id"?: string,"user_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "went_again_answers_trip_id_fkey"
      columns: ["trip_id"]
isOneToOne: false
      referencedRelation: "trips"
      referencedColumns: ["id"]
    }
                  ]
                }
          }
          Views: {
            [_ in never]: never
          }
          Functions: {
            "add_expense":
{ Args: { "p_amount_minor": number,"p_booking_id"?: string,"p_currency": string,"p_description": string,"p_paid_by": string,"p_shares": Json,"p_trip_id": string }; Returns: string
                           },
"admin_month_totals":
{ Args: Record<PropertyKey, never>; Returns: {
              "all_microusd": number,"calls": number,"guest_microusd": number
            }[]
                           },
"admin_organizer_costs":
{ Args: Record<PropertyKey, never>; Returns: {
              "month_microusd": number,"organizer_id": string,"organizer_name": string,"total_microusd": number,"trips": number
            }[]
                           },
"admin_trip_costs":
{ Args: Record<PropertyKey, never>; Returns: {
              "group_id": string,"guest_microusd": number,"month_microusd": number,"organizer_id": string,"organizer_name": string,"people": number,"total_microusd": number,"trip_id": string,"trip_name": string
            }[]
                           },
"admin_trip_funnel":
{ Args: Record<PropertyKey, never>; Returns: {
              "cost_microusd": number,"created_at": string,"dates_locked_at": string,"end_date": string,"fifth_set_up_at": string,"first_booking_at": string,"guest_claimed_at": string,"internal_flag": boolean,"invited": number,"last_activity_at": string,"organizer_id": string,"organizer_opted_out": boolean,"people": number,"set_up": number,"status": string,"trip_id": string,"trip_name": string
            }[]
                           },
"agent_take_reply":
{ Args: { "p_max": number,"p_user": string }; Returns: boolean
                           },
"anonymous_alone":
{ Args: Record<PropertyKey, never>; Returns: boolean
                           },
"answer_went_again":
{ Args: { "p_trip_id": string,"p_yes": boolean }; Returns: boolean
                           },
"availability_grid":
{ Args: { "p_trip_id": string }; Returns: {
              "day": string,"label": string,"privacy": string,"status": string,"user_id": string
            }[]
                           },
"booking_group":
{ Args: { "p_booking_id": string }; Returns: string
                           },
"bump_learning_signal":
{ Args: { "p_signal": string,"p_trip_id": string }; Returns: undefined
                           },
"confirm_import":
{ Args: { "p_booking": Json,"p_confirmation_code": string,"p_group_id": string,"p_pending_id"?: string,"p_trip_end": string,"p_trip_name": string,"p_trip_start": string }; Returns: {
              "booking_id": string,"created_trip": boolean,"trip_id": string
            }[]
                           },
"count_fake_door_click":
{ Args: { "p_trip_id": string }; Returns: undefined
                           },
"create_group":
{ Args: { "p_name": string }; Returns: string
                           },
"date_option_trip":
{ Args: { "p_option_id": string }; Returns: string
                           },
"date_vote_totals":
{ Args: { "p_trip_id": string }; Returns: {
              "maybe": number,"no": number,"option_id": string,"yes": number
            }[]
                           },
"decide_join_request":
{ Args: { "p_approve": boolean,"p_group_id": string,"p_user_id": string }; Returns: undefined
                           },
"disconnect_calendar":
{ Args: { "p_provider": string }; Returns: undefined
                           },
"group_texts_off":
{ Args: { "p_group_id": string }; Returns: {
              "user_id": string
            }[]
                           },
"group_usage":
{ Args: { "p_group_id": string }; Returns: {
              "all_month_microusd": number,"calls_today": number,"caps_hit_today": (string)[],"group_month_microusd": number
            }[]
                           },
"groups_blocking_account_deletion":
{ Args: Record<PropertyKey, never>; Returns: {
              "group_id": string,"group_name": string
            }[]
                           },
"guest_purge":
{ Args: Record<PropertyKey, never>; Returns: number
                           },
"guest_start":
{ Args: { "p_ip_hash": string,"p_max": number,"p_token_hash": string }; Returns: string
                           },
"guest_take_reply":
{ Args: { "p_id": string,"p_max": number }; Returns: boolean
                           },
"invite_preview":
{ Args: { "p_token": string }; Returns: {
              "already_member": boolean,"group_id": string,"group_name": string,"removed": boolean,"requested": boolean
            }[]
                           },
"is_group_member":
{ Args: { "p_group_id": string }; Returns: boolean
                           },
"is_group_organizer":
{ Args: { "p_group_id": string }; Returns: boolean
                           },
"is_organizer_of":
{ Args: { "p_user_id": string }; Returns: boolean
                           },
"is_trip_group_member":
{ Args: { "p_trip_id": string,"p_user_id": string }; Returns: boolean
                           },
"itinerary_item_trip":
{ Args: { "p_item_id": string }; Returns: string
                           },
"join_group":
{ Args: { "p_token": string }; Returns: string
                           },
"keep_alive":
{ Args: Record<PropertyKey, never>; Returns: string
                           },
"leave_group":
{ Args: { "p_group_id": string }; Returns: undefined
                           },
"list_join_requests":
{ Args: { "p_group_id": string }; Returns: {
              "created_at": string,"display_name": string,"email": string,"user_id": string
            }[]
                           },
"listing_trip":
{ Args: { "p_listing_id": string }; Returns: string
                           },
"listing_vote_totals":
{ Args: { "p_trip_id": string }; Returns: {
              "listing_id": string,"votes": number
            }[]
                           },
"mark_named_trips":
{ Args: Record<PropertyKey, never>; Returns: {
              "flagged": string,"matched": number,"rule": string
            }[]
                           },
"my_calendar_connections":
{ Args: Record<PropertyKey, never>; Returns: {
              "last_error": string,"last_synced_at": string,"provider": string
            }[]
                           },
"profile_completion_for_group":
{ Args: { "p_group_id": string }; Returns: {
              "display_name": string,"is_complete": boolean,"role": Database["public"]['Enums']["member_role"],"user_id": string
            }[]
                           },
"profile_is_complete":
{ Args: { "p_user_id": string }; Returns: boolean
                           },
"record_milestone":
{ Args: { "p_step": string,"p_trip_id": string }; Returns: undefined
                           },
"record_trip_outcome":
{ Args: { "p_lodging_type": string,"p_origin_regions": (string)[],"p_trip_id": string }; Returns: undefined
                           },
"regenerate_invite":
{ Args: { "p_group_id": string }; Returns: string
                           },
"shares_group_with":
{ Args: { "p_user_id": string }; Returns: boolean
                           },
"shares_private_with_me":
{ Args: { "p_user_id": string }; Returns: boolean
                           },
"similar_trip_patterns":
{ Args: { "p_group_size_band": string,"p_season": string }; Returns: {
              "destination": string,"trips": number,"went_again_no": number,"went_again_yes": number
            }[]
                           },
"take_provider_quota":
{ Args: { "p_limit": number,"p_provider": string }; Returns: boolean
                           },
"trip_anonymous_days":
{ Args: { "p_trip_id": string }; Returns: {
              "busy": number,"day": string,"free": number,"soft": number
            }[]
                           },
"trip_anonymous_windows":
{ Args: { "p_nights": number,"p_trip_id": string }; Returns: {
              "busy": number,"free": number,"soft": number,"start_day": string
            }[]
                           },
"trip_availability":
{ Args: { "p_trip_id": string }; Returns: {
              "day": string,"display_name": string,"label": string,"status": string,"user_id": string
            }[]
                           },
"trip_excluded_from_learning":
{ Args: { "p_trip_id": string }; Returns: boolean
                           },
"trip_feed":
{ Args: { "p_token": string }; Returns: {
              "booking_address": string,"booking_end": string,"booking_id": string,"booking_kind": string,"booking_name": string,"booking_start": string,"check_in_time": string,"check_out_time": string,"destination": string,"end_date": string,"name": string,"start_date": string,"trip_id": string,"updated_at": string
            }[]
                           },
"trip_feed_itinerary":
{ Args: { "p_token": string }; Returns: {
              "day": string,"details": string,"item_id": string,"place": string,"start_time": string,"title": string
            }[]
                           },
"trip_group":
{ Args: { "p_trip_id": string }; Returns: string
                           },
"trip_type_of":
{ Args: { "p_trip_id": string }; Returns: string
                           },
"valid_airports":
{ Args: { "codes": (string)[] }; Returns: boolean
                           },
"valid_tags":
{ Args: { "tags": (string)[] }; Returns: boolean
                           },
"waitlist_add":
{ Args: { "p_consent_text": string,"p_consent_version": string,"p_phone": string }; Returns: undefined
                           },
"waitlist_check_rate":
{ Args: { "p_ip_hash": string,"p_max"?: number }; Returns: boolean
                           },
"waitlist_delete":
{ Args: { "p_phone": string }; Returns: number
                           },
"waitlist_purge":
{ Args: Record<PropertyKey, never>; Returns: number
                           },
"went_again_pending":
{ Args: { "p_trip_id": string }; Returns: boolean
                           }
          }
          Enums: {
            "booking_kind": "lodging"|"car"|"flight"|"activity"|"other"|"dining","budget_band": "low"|"medium"|"high","channel_kind": "telegram"|"webchat"|"imessage","member_role": "organizer"|"member","pace_pref": "chill"|"balanced"|"packed","paying_for": "self"|"self_plus"|"covered","rsvp_status": "in"|"out"|"maybe","ski_pref": "none"|"ski"|"snowboard"|"both","trip_entry_mode": "new"|"imported","trip_status": "draft"|"dates_locked"|"booked"|"done"
          }
          CompositeTypes: {
            [_ in never]: never
          }
        }
}

type DatabaseWithoutInternals = Omit<Database, '__InternalSupabase'>

type DefaultSchema = DatabaseWithoutInternals[Extract<keyof Database, "public">]

export type Tables<
  DefaultSchemaTableNameOrOptions extends
    | keyof (DefaultSchema["Tables"] & DefaultSchema["Views"])
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
        DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])
    : never = never
> = DefaultSchemaTableNameOrOptions extends { schema: keyof DatabaseWithoutInternals }
  ? (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
      DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])[TableName] extends {
      Row: infer R
    }
    ? R
    : never
  : DefaultSchemaTableNameOrOptions extends keyof (DefaultSchema["Tables"] & DefaultSchema["Views"])
  ? (DefaultSchema["Tables"] & DefaultSchema["Views"])[DefaultSchemaTableNameOrOptions] extends {
      Row: infer R
    }
    ? R
    : never
  : never

export type TablesInsert<
  DefaultSchemaTableNameOrOptions extends
    | keyof DefaultSchema["Tables"]
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never = never
> = DefaultSchemaTableNameOrOptions extends { schema: keyof DatabaseWithoutInternals }
  ? DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"][TableName] extends {
      Insert: infer I
    }
    ? I
    : never
  : DefaultSchemaTableNameOrOptions extends keyof DefaultSchema["Tables"]
  ? DefaultSchema["Tables"][DefaultSchemaTableNameOrOptions] extends {
      Insert: infer I
    }
    ? I
    : never
  : never

export type TablesUpdate<
  DefaultSchemaTableNameOrOptions extends
    | keyof DefaultSchema["Tables"]
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never = never
> = DefaultSchemaTableNameOrOptions extends { schema: keyof DatabaseWithoutInternals }
  ? DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"][TableName] extends {
      Update: infer U
    }
    ? U
    : never
  : DefaultSchemaTableNameOrOptions extends keyof DefaultSchema["Tables"]
  ? DefaultSchema["Tables"][DefaultSchemaTableNameOrOptions] extends {
      Update: infer U
    }
    ? U
    : never
  : never

export type Enums<
  DefaultSchemaEnumNameOrOptions extends
    | keyof DefaultSchema["Enums"]
    | { schema: keyof DatabaseWithoutInternals },
  EnumName extends DefaultSchemaEnumNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"]
    : never = never
> = DefaultSchemaEnumNameOrOptions extends { schema: keyof DatabaseWithoutInternals }
  ? DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"][EnumName]
  : DefaultSchemaEnumNameOrOptions extends keyof DefaultSchema["Enums"]
  ? DefaultSchema["Enums"][DefaultSchemaEnumNameOrOptions]
  : never

export type CompositeTypes<
  PublicCompositeTypeNameOrOptions extends
    | keyof DefaultSchema["CompositeTypes"]
    | { schema: keyof DatabaseWithoutInternals },
  CompositeTypeName extends PublicCompositeTypeNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"]
    : never = never
> = PublicCompositeTypeNameOrOptions extends { schema: keyof DatabaseWithoutInternals }
  ? DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"][CompositeTypeName]
  : PublicCompositeTypeNameOrOptions extends keyof DefaultSchema["CompositeTypes"]
  ? DefaultSchema["CompositeTypes"][PublicCompositeTypeNameOrOptions]
  : never

export const Constants = {
  "graphql_public": {
          Enums: {
            
          }
        },"public": {
          Enums: {
            "booking_kind": ["lodging", "car", "flight", "activity", "other", "dining"],"budget_band": ["low", "medium", "high"],"channel_kind": ["telegram", "webchat", "imessage"],"member_role": ["organizer", "member"],"pace_pref": ["chill", "balanced", "packed"],"paying_for": ["self", "self_plus", "covered"],"rsvp_status": ["in", "out", "maybe"],"ski_pref": ["none", "ski", "snowboard", "both"],"trip_entry_mode": ["new", "imported"],"trip_status": ["draft", "dates_locked", "booked", "done"]
          }
        }
} as const
